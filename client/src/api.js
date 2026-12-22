import { getSession } from './session.js';

// Calls the backend and returns the JSON. Throws an Error with the server's message if it fails.
export async function api(path, method = 'GET', body) {
  const headers = {};
  const token = getSession()?.token;
  if (token) headers.Authorization = `Bearer ${token}`;

  // For a file (FormData) the browser sets the Content-Type itself
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(path, { method, headers, body });
  // If the backend is down, the proxy answers with something that is not JSON
  const data = await res.json().catch(() => ({ error: 'Cannot reach the server' }));
  if (!res.ok) throw new Error(data.error);
  return data;
}
