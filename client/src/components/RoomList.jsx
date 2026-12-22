import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function RoomList({ currentRoom, onOpen }) {
  const [allRooms, setAllRooms] = useState([]);
  const [myRooms, setMyRooms] = useState([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  async function loadRooms() {
    const [all, mine] = await Promise.all([api('/rooms'), api('/rooms/mine')]);
    setAllRooms(all);
    setMyRooms(mine);
  }

  useEffect(() => {
    loadRooms().catch((err) => setError(err.message));
  }, []);

  // getRoom creates or joins a room and returns it; then we open it
  async function openNew(getRoom) {
    setError('');
    try {
      const room = await getRoom();
      await loadRooms();
      onOpen(room);
    } catch (err) {
      setError(err.message);
    }
  }

  function create(event) {
    event.preventDefault();
    openNew(async () => {
      const room = await api('/rooms', 'POST', { name });
      setName('');
      return room;
    });
  }

  const myIds = myRooms.map((room) => room._id);
  const otherRooms = allRooms.filter((room) => !myIds.includes(room._id));

  return (
    <div className="rooms">
      <form className="row" onSubmit={create}>
        <input placeholder="New room name" value={name} onChange={(e) => setName(e.target.value)} required />
        <button>Create</button>
      </form>
      {error && <p className="error">{error}</p>}

      <h2>My rooms</h2>
      {myRooms.map((room) => (
        <button
          key={room._id}
          className={room._id === currentRoom?._id ? 'room active' : 'room'}
          onClick={() => onOpen(room)}
        >
          # {room.name}
        </button>
      ))}

      <h2>Other rooms</h2>
      {otherRooms.map((room) => (
        <div key={room._id} className="row other">
          <span># {room.name}</span>
          <button onClick={() => openNew(() => api(`/rooms/${room._id}/join`, 'POST'))}>Join</button>
        </div>
      ))}
    </div>
  );
}
