import { useState } from 'react';
import { api } from '../api.js';

export default function MessageInput({ roomId, socket }) {
  const [text, setText] = useState('');
  const [notice, setNotice] = useState(''); // the answer to /help, only for this user
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Blocks a second click while the first message or image is still being sent
  async function run(action) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  function send(event) {
    event.preventDefault();
    if (busy) return;
    run(async () => {
      const res = await socket.emitWithAck('message:send', { roomId, text });
      if (res.error) throw new Error(res.error);
      setText('');
      setNotice(res.notice || '');
    });
  }

  // The new image message comes back through the socket, like a text message
  function sendImage(event) {
    const file = event.target.files[0];
    event.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    const form = new FormData();
    form.append('image', file);
    run(() => api(`/rooms/${roomId}/images`, 'POST', form));
  }

  function type(event) {
    setText(event.target.value);
    socket.volatile.emit('typing', { roomId }); // volatile: dropped, not queued, while offline
  }

  return (
    <form className="input" onSubmit={send}>
      {notice && <p className="notice">{notice}</p>}
      {error && <p className="error">{error}</p>}
      <div className="row">
        <label className="upload">
          Image
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={sendImage}
            disabled={busy}
          />
        </label>
        <input
          placeholder="Type a message, @ai a question, or /help"
          value={text}
          onChange={type}
          readOnly={busy}
          maxLength={2000}
          required
        />
        <button disabled={busy}>Send</button>
      </div>
    </form>
  );
}
