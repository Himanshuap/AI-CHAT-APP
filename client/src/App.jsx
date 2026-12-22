import { useState } from 'react';
import AuthForm from './components/AuthForm.jsx';
import ChatPage from './components/ChatPage.jsx';
import { getSession, saveSession, clearSession } from './session.js';

export default function App() {
  const [session, setSession] = useState(getSession);

  function login(newSession) {
    saveSession(newSession);
    setSession(newSession);
  }

  function logout() {
    clearSession();
    setSession(null);
  }

  if (!session) return <AuthForm onLogin={login} />;
  return <ChatPage session={session} onLogout={logout} />;
}
