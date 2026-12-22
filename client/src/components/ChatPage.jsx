import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import RoomList from './RoomList.jsx';
import ChatRoom from './ChatRoom.jsx';

export default function ChatPage({ session, onLogout }) {
  const [socket, setSocket] = useState(null);
  const [room, setRoom] = useState(null);
  const [offline, setOffline] = useState(false);

  // One socket for the whole login, shared by all rooms
  useEffect(() => {
    const newSocket = io({ auth: { token: session.token } });
    newSocket.on('connect', () => setOffline(false));
    newSocket.on('disconnect', () => setOffline(true));
    newSocket.on('connect_error', (err) => {
      // Sent by socketAuth.js on the server: the user must log in again
      if (err.message === 'Invalid or expired token') return onLogout();
      setOffline(true);
    });
    setSocket(newSocket);

    return () => {
      newSocket.off();
      newSocket.disconnect();
    };
  }, [session.token]);

  return (
    <div className="page">
      <aside>
        <header>
          <strong>{session.user.name}</strong>
          <button className="link" onClick={onLogout}>Log out</button>
        </header>
        <RoomList currentRoom={room} onOpen={setRoom} />
      </aside>
      <main>
        {offline && <p className="error">Connection lost. Trying again...</p>}
        {/* key: a different room gets a new ChatRoom, so no state is left from the old room */}
        {room && socket ? (
          <ChatRoom key={room._id} room={room} socket={socket} userId={session.user.id} />
        ) : (
          <p className="empty">Choose a room to start chatting</p>
        )}
      </main>
    </div>
  );
}
