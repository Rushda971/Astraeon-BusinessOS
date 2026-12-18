import { apiRequest } from '../api/client';

const query = (values) => { const params = new URLSearchParams(); Object.entries(values || {}).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') params.set(key, value); }); return params.size ? `?${params}` : ''; };
export const reservationsApi = {
  getTables: () => apiRequest('/api/reservations/tables', { authenticated: true }),
  createTable: (data) => apiRequest('/api/reservations/tables', { method: 'POST', authenticated: true, body: JSON.stringify(data) }),
  updateTable: (id, data) => apiRequest(`/api/reservations/tables/${id}`, { method: 'PATCH', authenticated: true, body: JSON.stringify(data) }),
  getReservations: (range) => apiRequest('/api/reservations' + query(range), { authenticated: true }),
  createReservation: (data) => apiRequest('/api/reservations', { method: 'POST', authenticated: true, body: JSON.stringify(data) }),
  updateReservationDetails: (id, data) => apiRequest(`/api/reservations/${id}`, { method: 'PATCH', authenticated: true, body: JSON.stringify(data) }),
  updateReservation: (id, data) => apiRequest(`/api/reservations/${id}/status`, { method: 'PATCH', authenticated: true, body: JSON.stringify(data) }),
};
