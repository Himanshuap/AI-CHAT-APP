// The login is kept in localStorage, so a page refresh does not log the user out.
// Shape: { token, user: { id, name, email } }
const KEY = 'session';

export const getSession = () => JSON.parse(localStorage.getItem(KEY));
export const saveSession = (session) => localStorage.setItem(KEY, JSON.stringify(session));
export const clearSession = () => localStorage.removeItem(KEY);
