const { io } = require('socket.io-client');

// node scripts/chatTest.js listen <token> <roomId>
// node scripts/chatTest.js send <token> <roomId> <text>
// Set CHAT_URL to choose a server, e.g. http://localhost:5001
const [mode, token, roomId, text] = process.argv.slice(2);
const socket = io(process.env.CHAT_URL || 'http://localhost:5000', { auth: { token } });

socket.on('connect_error', (err) => console.log('❌ refused:', err.message));

if (mode === 'listen') {
  socket.on('connect', () => {
    socket.emit('room:join', { roomId }, (res) => console.log('👂 join:', res));
  });
  socket.on('message:new', (msg) => console.log(`📩 ${msg.sender.name}: ${msg.text}`));
}

if (mode === 'send') {
  socket.on('connect', () => {
    socket.emit('message:send', { roomId, text }, (res) => {
      console.log('ack:', res);
      socket.disconnect();
    });
  });
}