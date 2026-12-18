import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';

const formatDate = (value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export default function Settings() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.fullName || '');
  const [restaurantName, setRestaurantName] = useState('');
  const [sessions, setSessions] = useState([]);
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingRestaurant, setSavingRestaurant] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [profileResponse, sessionsResponse, restaurantResponse] = await Promise.all([
        apiRequest('/api/auth/profile', { authenticated: true }),
        apiRequest('/api/auth/sessions', { authenticated: true }),
        apiRequest('/api/restaurant', { authenticated: true }),
      ]);
      setUser(profileResponse.data.user);
      setName(profileResponse.data.user.fullName);
      setSessions(sessionsResponse.data.sessions || []);
      setRestaurantName(restaurantResponse.data.restaurant.name);
    } catch (requestError) {
      setError(requestError.message || 'Settings could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const saveProfile = async (event) => {
    event.preventDefault(); setError(''); setMessage(''); setSavingProfile(true);
    try {
      const response = await apiRequest('/api/auth/profile', { method: 'PATCH', authenticated: true, body: JSON.stringify({ fullName: name }) });
      setUser(response.data.user); setName(response.data.user.fullName); setMessage('Profile saved.');
    } catch (requestError) { setError(requestError.message || 'Profile could not be saved.'); }
    finally { setSavingProfile(false); }
  };

  const changePassword = async (event) => {
    event.preventDefault(); setError(''); setMessage('');
    if (password.newPassword !== password.confirmPassword) { setError('New passwords do not match.'); return; }
    setSavingPassword(true);
    try {
      const response = await apiRequest('/api/auth/change-password', { method: 'POST', authenticated: true, body: JSON.stringify({ currentPassword: password.currentPassword, newPassword: password.newPassword }) });
      setMessage(response.message || 'Password changed.'); setPassword({ currentPassword: '', newPassword: '', confirmPassword: '' }); await load();
    } catch (requestError) { setError(requestError.message || 'Password could not be changed.'); }
    finally { setSavingPassword(false); }
  };

  const saveRestaurant = async (event) => {
    event.preventDefault(); setError(''); setMessage(''); setSavingRestaurant(true);
    try {
      const response = await apiRequest('/api/restaurant', { method: 'PATCH', authenticated: true, body: JSON.stringify({ name: restaurantName }) });
      setRestaurantName(response.data.restaurant.name); setUser((current) => current ? { ...current, restaurant: response.data.restaurant } : current); setMessage('Restaurant name saved.');
    } catch (requestError) { setError(requestError.message || 'Restaurant settings could not be saved.'); }
    finally { setSavingRestaurant(false); }
  };

  const revokeSession = async (session) => {
    if (!window.confirm(session.current ? 'Sign out from this browser?' : 'Sign out this session?')) return;
    setError(''); setMessage('');
    try {
      await apiRequest(`/api/auth/sessions/${session.id}`, { method: 'DELETE', authenticated: true });
      if (session.current) { logout(); navigate('/login'); return; }
      setSessions((current) => current.filter((item) => item.id !== session.id)); setMessage('Session signed out.');
    } catch (requestError) { setError(requestError.message || 'Session could not be revoked.'); }
  };

  return <div className="dashboard-shell"><Sidebar /><main className="reports-page settings-page">
    <header className="reports-header"><div><span className="eyebrow">Workspace preferences</span><h1>Account settings</h1><p>Manage your profile, password, sessions, and restaurant identity.</p></div></header>
    {error && <div className="dashboard-error" role="alert">{error}</div>}
    {message && <div className="settings-message" role="status">{message}</div>}
    {loading ? <p className="loading-state" role="status">Loading settings…</p> : <div className="settings-grid">
      <section className="settings-card"><header><div><h2>Your profile</h2><p>Update the name shown in your workspace.</p></div></header><form className="settings-form" onSubmit={saveProfile}><label>Full name<input autoComplete="name" minLength={2} maxLength={100} required value={name} onChange={(event) => setName(event.target.value)} /></label><label>Email<input type="email" value={user?.email || ''} readOnly aria-describedby="settings-email-note" /></label><small id="settings-email-note">Email changes are not available because they require a verification flow.</small><button className="primary-button" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save profile'}</button></form></section>

      <section className="settings-card"><header><div><h2>Restaurant identity</h2><p>Set the workspace name used by your team.</p></div></header><form className="settings-form" onSubmit={saveRestaurant}><label>Restaurant name<input minLength={2} maxLength={120} required value={restaurantName} onChange={(event) => setRestaurantName(event.target.value)} readOnly={user?.role !== 'OWNER'} /></label>{user?.role === 'OWNER' ? <button className="primary-button" disabled={savingRestaurant}>{savingRestaurant ? 'Saving…' : 'Save restaurant name'}</button> : <small>Only the restaurant owner can change this setting.</small>}</form></section>

      <section className="settings-card"><header><div><h2>Change password</h2><p>Use at least 8 characters. Other sessions will be signed out.</p></div></header><form className="settings-form" onSubmit={changePassword}><label>Current password<input autoComplete="current-password" type="password" required value={password.currentPassword} onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })} /></label><label>New password<input autoComplete="new-password" type="password" minLength={8} maxLength={128} required value={password.newPassword} onChange={(event) => setPassword({ ...password, newPassword: event.target.value })} /></label><label>Confirm new password<input autoComplete="new-password" type="password" minLength={8} maxLength={128} required value={password.confirmPassword} onChange={(event) => setPassword({ ...password, confirmPassword: event.target.value })} /></label><button className="primary-button" disabled={savingPassword}>{savingPassword ? 'Updating…' : 'Change password'}</button></form></section>

      <section className="settings-card settings-card--sessions"><header><div><h2>Active sessions</h2><p>Sign out a browser session you no longer use.</p></div></header>{sessions.length ? <ul className="settings-sessions">{sessions.map((session) => <li key={session.id}><span><strong>{session.current ? 'This browser' : 'Signed-in session'}</strong><small>Started {formatDate(session.createdAt)} · Expires {formatDate(session.expiresAt)}</small></span><button className="secondary-button" type="button" onClick={() => revokeSession(session)}>{session.current ? 'Sign out' : 'Revoke'}</button></li>)}</ul> : <p className="empty-state">No active sessions found.</p>}</section>
    </div>}
  </main></div>;
}
