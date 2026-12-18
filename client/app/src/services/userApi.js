import { apiRequest } from '../api/client';

const query = (params = {}) => {
  const values = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value !== '' && value !== null && value !== undefined) values.set(key, value); });
  const serialized = values.toString();
  return serialized ? `?${serialized}` : '';
};

export const userApi = {
  list: (params) => apiRequest(`/api/users${query(params)}`, { authenticated: true }),
  invite: (data) => apiRequest('/api/users', { method: 'POST', authenticated: true, body: JSON.stringify(data) }),
  setRole: (id, role) => apiRequest(`/api/users/${id}/role`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ role }) }),
  setStatus: (id, status) => apiRequest(`/api/users/${id}/status`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ status }) }),
  listUnlinkedEmployees: () => apiRequest('/api/users/employee-link-options', { authenticated: true }),
  linkEmployee: (id, employeeId) => apiRequest(`/api/users/${id}/employee`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ employeeId }) }),
  audit: (params) => apiRequest(`/api/users/audit-events${query(params)}`, { authenticated: true }),
};
