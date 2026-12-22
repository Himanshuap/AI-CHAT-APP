import { useEffect, useReducer, useRef, useState } from 'react';
import { api } from '../api.js';
import { messagesReducer, initialState } from '../messagesReducer.js';
import MessageList from './MessageList.jsx';
import MessageInput from './MessageInput.jsx';

const ONLINE_REFRESH_MS = 10000;
const TYPING_HIDE_MS = 4000; // the server repeats the event every 3s while someone types

export default function ChatRoom({ room, socket, userId }) {
  const [state, dispatch] = useReducer(messagesReducer, initialState);
  const [online, setOnline] = useState([]);
  const [typingName, setTypingName] = useState('');
  const [error, setError] = useState('');
  const typingTimer = useRef();
  const roomId = room._id;

  async function loadPage(before) {
    const query = before ? `?before=${before}` : '';
    const page = await api(`/rooms/${roomId}/messages${query}`);
    dispatch({ type: 'page', before, page });
  }

  // Join the room and listen to its live events
  useEffect(() => {
    async function open() {
      setError('');
      dispatch({ type: 'reset' });
      try {
        // Join before loading history, so a message sent in between is not missed
        const res = await socket.emitWithAck('room:join', { roomId });
        if (res.error) throw new Error(res.error);
        await loadPage(null);
      } catch (err) {
        setError(err.message);
      }
    }

    function showTyping(name) {
      setTypingName(name);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTypingName(''), TYPING_HIDE_MS);
    }

    // The socket stays in every room we opened, so skip events from the other rooms
    const listeners = {
      // After a reconnect the server has forgotten our rooms, so open the room again
      connect: open,
      'message:new': (message) => {
        if (message.room !== roomId) return;
        dispatch({ type: 'message', message });
        setTypingName('');
      },
      'ai:token': (data) => data.roomId === roomId && dispatch({ type: 'aiToken', ...data }),
      'ai:done': (data) => data.roomId === roomId && dispatch({ type: 'aiDone', ...data }),
      typing: (data) => data.roomId === roomId && showTyping(data.name),
    };

    for (const [event, listener] of Object.entries(listeners)) socket.on(event, listener);
    if (socket.connected) open(); // if not, the connect event will do it

    return () => {
      for (const [event, listener] of Object.entries(listeners)) socket.off(event, listener);
      clearTimeout(typingTimer.current);
    };
  }, [socket, roomId]);

  // Presence has no live event, so ask for it again every few seconds
  useEffect(() => {
    const loadOnline = () => api(`/rooms/${roomId}/online`).then(setOnline).catch((err) => setError(err.message));
    loadOnline();
    const timer = setInterval(loadOnline, ONLINE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [roomId]);

  return (
    <>
      <header>
        <h1># {room.name}</h1>
        <span className="online">Online: {online.map((user) => user.name).join(', ')}</span>
      </header>
      {error && <p className="error">{error}</p>}
      <MessageList
        messages={state.messages}
        aiReplies={state.aiReplies}
        userId={userId}
        hasOlder={state.nextCursor !== null}
        onLoadOlder={() => loadPage(state.nextCursor).catch((err) => setError(err.message))}
      />
      <p className="typing">{typingName && `${typingName} is typing...`}</p>
      <MessageInput roomId={roomId} socket={socket} />
    </>
  );
}
