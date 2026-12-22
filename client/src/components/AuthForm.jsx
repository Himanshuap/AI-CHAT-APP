import { useState } from 'react';
import { api } from '../api.js';

export default function AuthForm({ onLogin }) {
  const [isSignup, setIsSignup] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault(); // stop the browser from reloading the page
    setError('');
    try {
      if (isSignup) await api('/auth/signup', 'POST', form);
      // Signup returns no token, so log in after it
      onLogin(await api('/auth/login', 'POST', { email: form.email, password: form.password }));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="auth" onSubmit={submit}>
      <h1>AI Chat</h1>
      {isSignup && <input name="name" placeholder="Name" value={form.name} onChange={update} required />}
      <input name="email" type="email" placeholder="Email" value={form.email} onChange={update} required />
      <input name="password" type="password" placeholder="Password" value={form.password} onChange={update} required />
      <button>{isSignup ? 'Sign up' : 'Log in'}</button>
      {error && <p className="error">{error}</p>}
      <button type="button" className="link" onClick={() => setIsSignup(!isSignup)}>
        {isSignup ? 'I already have an account' : 'Create an account'}
      </button>
    </form>
  );
}
