import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { userApi } from '../services/userApi';

const roleLabels = { OWNER: 'Owner', MANAGER: 'Manager', HEAD_CHEF: 'Head chef', CHEF: 'Chef', CASHIER: 'Cashier', INVENTORY_MANAGER: 'Inventory manager', ACCOUNTANT: 'Accountant', STAFF: 'Staff (legacy)' };

export default function UserManagement() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]); const [roles, setRoles] = useState([]); const [unlinkedEmployees, setUnlinkedEmployees] = useState([]); const [linkSelections, setLinkSelections] = useState({}); const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 }); const [page, setPage] = useState(1); const [search, setSearch] = useState(''); const [roleFilter, setRoleFilter] = useState(''); const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({ fullName: '', email: '', role: 'CHEF' }); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try { const [response, employeeOptions] = await Promise.all([userApi.list({ search, role: roleFilter, status: statusFilter, page, limit: 20 }), userApi.listUnlinkedEmployees()]); setUsers(response.data.users || []); setRoles(response.data.roles || []); setUnlinkedEmployees(employeeOptions.data.employees || []); setPagination(response.data.pagination || { page: 1, totalPages: 1, total: 0 }); setError(''); }
    catch (requestError) { setError(requestError.message || 'User accounts could not be loaded.'); }
    finally { setLoading(false); }
  }, [search, roleFilter, statusFilter, page]);
  useEffect(() => { const timeout = setTimeout(load, search ? 220 : 0); return () => clearTimeout(timeout); }, [load, search]);

  const invite = async (event) => {
    event.preventDefault(); if (form.role === 'OWNER' && !window.confirm(`Invite ${form.fullName} as an Owner? Owners can view sensitive records, change permissions, and access all modules.`)) return; setSaving(true); setError(''); setNotice('');
    try { const response = await userApi.invite(form); setNotice(response.message || 'Password setup instructions sent.'); setForm({ fullName: '', email: '', role: 'CHEF' }); await load(); }
    catch (requestError) { setError(requestError.message || 'Invitation could not be sent.'); }
    finally { setSaving(false); }
  };
  const setRole = async (target, role) => {
    if (role === target.role || !window.confirm(`Change ${target.fullName}'s role from ${roleLabels[target.role] || target.role} to ${roleLabels[role] || role}?`)) return;
    setError(''); setNotice('');
    try { await userApi.setRole(target.id, role); setNotice(`${target.fullName}'s role was updated.`); await load(); }
    catch (requestError) { setError(requestError.message || 'Role could not be changed.'); }
  };
  const setStatus = async (target) => {
    const status = target.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (!window.confirm(`${status === 'INACTIVE' ? 'Deactivate' : 'Activate'} ${target.fullName}?${status === 'INACTIVE' ? ' Their active sessions will be revoked.' : ''}`)) return;
    setError(''); setNotice('');
    try { await userApi.setStatus(target.id, status); setNotice(`${target.fullName} is now ${status.toLowerCase()}.`); await load(); }
    catch (requestError) { setError(requestError.message || 'Account status could not be changed.'); }
  };
  const linkEmployee = async (account) => {
    const employee = unlinkedEmployees.find((item) => String(item.id) === String(linkSelections[account.id]));
    if (!employee) return;
    const employeeName = `${employee.firstName} ${employee.lastName}`;
    const matching = employee.email.trim().toLowerCase() === account.email.trim().toLowerCase();
    const detail = `Link ${account.email} to ${employeeName} (${employee.email})?${matching ? '' : '\n\nThe email addresses differ. Confirm you selected the correct person.'}\n\nIf either record is inactive, both will be set inactive.`;
    if (!window.confirm(detail)) return;
    setError(''); setNotice('');
    try { await userApi.linkEmployee(account.id, employee.id); setNotice(`${account.fullName} is linked to ${employeeName}.`); await load(); }
    catch (requestError) { setError(requestError.message || 'Employee record could not be linked.'); }
  };
  const unlinkEmployee = async (account) => {
    if (!window.confirm(`Unlink ${account.employee.firstName} ${account.employee.lastName} from ${account.fullName}? Their current statuses will stay as they are, but future status changes will no longer sync.`)) return;
    setError(''); setNotice('');
    try { await userApi.linkEmployee(account.id, null); setNotice('Employee record unlinked.'); await load(); }
    catch (requestError) { setError(requestError.message || 'Employee record could not be unlinked.'); }
  };

  return <div className="dashboard-shell"><Sidebar /><motion.main className="reports-page access-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <header className="reports-header"><div><span className="eyebrow">Security & access</span><h1>Team access</h1><p>Invite teammates and give each person only the access needed for their role.</p></div><span className="access-count">{pagination.total} accounts</span></header>
    {error && <div className="form-message form-message--error" role="alert">{error}</div>}{notice && <div className="form-message form-message--success" role="status">{notice}</div>}
    <section className="access-invite"><div><span className="eyebrow">Invite a teammate</span><h2>Set up a staff account</h2><p>We’ll email a one-time code so they can set their own password.</p></div><form onSubmit={invite}><label>Name<input required minLength="2" maxLength="120" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></label><label>Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label>Role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{roles.map((role) => <option key={role} value={role}>{roleLabels[role] || role}</option>)}</select></label><button className="primary-button" disabled={saving}>{saving ? 'Sending…' : 'Send invitation'}</button></form></section>
    <section className="employee-directory access-directory"><div className="employee-directory__header"><div><span className="eyebrow">Access directory</span><h2>Restaurant accounts</h2></div><span>Role changes take effect on the next API request.</span></div>
      <div className="employee-toolbar"><label className="employee-search">⌕<input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search name or email" /></label><select aria-label="Filter by role" value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value); setPage(1); }}><option value="">All roles</option>{roles.map((role) => <option key={role} value={role}>{roleLabels[role] || role}</option>)}</select><select aria-label="Filter by account status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></div>
      <div className="employee-table-wrap"><table className="employee-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Account</th><th>Employee link</th><th>Email check</th><th>Added</th><th>Actions</th></tr></thead><tbody>{loading ? <tr><td colSpan="8" className="employee-table__empty">Loading accounts…</td></tr> : users.length ? users.map((account) => <tr key={account.id}><td><strong>{account.fullName}</strong>{account.id === user?.id && <small>Your account</small>}</td><td>{account.email}</td><td><select aria-label={`Role for ${account.fullName}`} value={account.role} disabled={account.id === user?.id} onChange={(event) => setRole(account, event.target.value)}>{roles.map((role) => <option key={role} value={role}>{roleLabels[role] || role}</option>)}</select></td><td><span className={`employee-status employee-status--${account.status.toLowerCase()}`}>{account.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span></td><td>{account.employee ? <div><strong>{account.employee.employeeCode} · {account.employee.firstName} {account.employee.lastName}</strong><small>{((account.employee.status === 'ACTIVE') === (account.status === 'ACTIVE')) ? 'Status synced' : 'Status differs'}</small><button className="access-action" type="button" onClick={() => unlinkEmployee(account)}>Unlink</button></div> : <div className="employee-link-control"><select aria-label={`Employee record for ${account.fullName}`} value={linkSelections[account.id] || ''} onChange={(event) => setLinkSelections((current) => ({ ...current, [account.id]: event.target.value }))}><option value="">Choose employee</option>{unlinkedEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName} · {employee.email}</option>)}</select><button className="access-action" type="button" disabled={!linkSelections[account.id]} onClick={() => linkEmployee(account)}>Link</button></div>}</td><td>{account.emailVerified ? 'Verified' : 'Pending'}</td><td>{new Date(account.createdAt).toLocaleDateString()}</td><td><button className="access-action" type="button" disabled={account.id === user?.id} onClick={() => setStatus(account)}>{account.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button></td></tr>) : <tr><td colSpan="8" className="employee-table__empty">No accounts match these filters.</td></tr>}</tbody></table></div><footer className="employee-pagination"><span>Page {pagination.page || 1} of {pagination.totalPages || 1}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button type="button" disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage(page + 1)}>Next</button></div></footer>
    </section>
  </motion.main></div>;
}
