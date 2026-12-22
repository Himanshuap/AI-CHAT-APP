import { useEffect, useRef } from 'react';

export default function MessageList({ messages, aiReplies, userId, hasOlder, onLoadOlder }) {
  const list = useRef();
  const atBottom = useRef(true); // false while the user is scrolled up, reading old messages
  const last = messages.at(-1);

  function trackScroll() {
    const { scrollHeight, scrollTop, clientHeight } = list.current;
    atBottom.current = scrollHeight - scrollTop - clientHeight < 50;
  }

  function scrollDown() {
    if (atBottom.current) list.current.scrollTop = list.current.scrollHeight;
  }

  // Runs for a new message or AI text, but not for "load older": that doesn't change the last message
  useEffect(() => {
    if (last?.sender?._id === userId) atBottom.current = true; // always show my own message
    scrollDown();
  }, [last?._id]);
  useEffect(scrollDown, [aiReplies]);

  return (
    <div className="messages" ref={list} onScroll={trackScroll}>
      {hasOlder && <button className="link" onClick={onLoadOlder}>Load older</button>}
      {messages.map((message) => (
        <Message key={message._id} message={message} isMine={message.sender?._id === userId} onImageLoad={scrollDown} />
      ))}
      {aiReplies.map((reply) => (
        <Message key={reply.replyId} message={{ type: 'ai', text: reply.text }} />
      ))}
    </div>
  );
}

function Message({ message, isMine, onImageLoad }) {
  const isAi = message.type === 'ai';
  return (
    <div className={`message ${isMine ? 'mine' : ''} ${isAi ? 'ai' : ''}`}>
      <strong>{isAi ? 'AI' : message.sender?.name}</strong>
      {/* An image has no height until it loads, so scroll again then */}
      {message.type === 'image' ? <img src={message.imageUrl} alt="" onLoad={onImageLoad} /> : <p>{message.text}</p>}
    </div>
  );
}
