import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Sidebar from '../components/Sidebar';
import { userApi } from '../services/userApi';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function AuditLog() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    userApi.audit({ limit: 50 }).then((response) => {
      if (active) setEvents(response.data.events || []);
    }).catch((requestError) => {
      if (active) setError(requestError.message || 'The audit log could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <div className="dashboard-shell"><Sidebar /><motion.main className="reports-page access-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <header className="reports-header"><div><span className="eyebrow">Security & access</span><h1>Audit log</h1><p>Review account, access, and operational changes for this restaurant.</p></div></header>
    {error && <div className="form-message form-message--error" role="alert">{error}</div>}
    <section className="employee-directory access-directory"><div className="employee-directory__header"><div><span className="eyebrow">Recent activity</span><h2>Security and operations events</h2></div><span>Newest first · {events.length} shown</span></div>
      <div className="employee-table-wrap"><table className="employee-table audit-table"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Resource</th><th>Outcome</th></tr></thead><tbody>
        {loading ? <tr><td colSpan="5" className="employee-table__empty">Loading audit events…</td></tr> : events.length ? events.map((event) => <tr key={event.id}><td>{dateTime.format(new Date(event.createdAt))}</td><td>{event.actor?.fullName || 'System'}</td><td><strong>{event.action.replaceAll('_', ' ').toLowerCase()}</strong></td><td>{event.resourceType}{event.resourceId ? ` · ${event.resourceId}` : ''}</td><td><span className={`employee-status employee-status--${event.outcome === 'SUCCESS' ? 'active' : 'inactive'}`}>{event.outcome}</span></td></tr>) : <tr><td colSpan="5" className="employee-table__empty">No recorded events yet. Account and operational activity will appear here.</td></tr>}
      </tbody></table></div>
    </section>
  </motion.main></div>;
}
