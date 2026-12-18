import { apiRequest } from '../api/client';
import { getToken } from '../api/client';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

async function downloadPdf(productId, password) {
  const response = await fetch(`${API_BASE_URL}/api/recipes/${productId}/pdf`, {
    method: 'POST',
    headers: { Accept: 'application/pdf', 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify({ password }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || 'Recipe PDF could not be generated.');
  }
  return response.blob();
}

export const recipesApi = {
  getProducts: () => apiRequest('/api/recipes', { authenticated: true }),
  getInventoryOptions: () => apiRequest('/api/recipes/inventory-options', { authenticated: true }),
  saveRecipe: (productId, data) => apiRequest(`/api/recipes/${productId}`, { method: 'PUT', authenticated: true, body: JSON.stringify(data) }),
  downloadPdf,
  getSafetyTasks: () => apiRequest('/api/food-safety/tasks', { authenticated: true }),
  createSafetyTask: (data) => apiRequest('/api/food-safety/tasks', { method: 'POST', authenticated: true, body: JSON.stringify(data) }),
  updateSafetyTask: (id, data) => apiRequest(`/api/food-safety/tasks/${id}`, { method: 'PATCH', authenticated: true, body: JSON.stringify(data) }),
  completeSafetyTask: (id, note = '') => apiRequest(`/api/food-safety/tasks/${id}/complete`, { method: 'POST', authenticated: true, body: JSON.stringify({ note }) }),
};
