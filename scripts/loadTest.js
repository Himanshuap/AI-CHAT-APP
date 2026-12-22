// k6 load test: 50 users keep loading the messages of one room for 20 seconds.
// LIMIT=20 is served from the Redis cache. LIMIT=19 is not cached, so it reads Mongo.
import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://nginx';
const LIMIT = __ENV.LIMIT || '20';

export const options = { vus: 50, duration: '20s' };

const params = (token) => ({
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
});

// Runs once: creates a user and a room with 20 messages (one full page, and the most the rate limit allows at once)
export function setup() {
  const name = `loadtest-${Date.now()}`;
  const user = JSON.stringify({ name, email: `${name}@example.com`, password: 'test1234' });
  http.post(`${BASE_URL}/auth/signup`, user, params());
  const token = http.post(`${BASE_URL}/auth/login`, user, params()).json('token');

  const roomId = http.post(`${BASE_URL}/rooms`, JSON.stringify({ name }), params(token)).json('_id');
  for (let i = 1; i <= 20; i++) {
    http.post(`${BASE_URL}/rooms/${roomId}/messages`, JSON.stringify({ text: `message ${i}` }), params(token));
  }
  return { token, roomId };
}

export default function ({ token, roomId }) {
  const res = http.get(`${BASE_URL}/rooms/${roomId}/messages?limit=${LIMIT}`, params(token));
  check(res, { 'status is 200': (r) => r.status === 200 });
}
