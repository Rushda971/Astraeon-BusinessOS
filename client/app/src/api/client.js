const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';
const TOKEN_KEY = 'astraeon_auth_token';
const LEGACY_TOKEN_KEY = 'token';
const pendingGets = new Map();

export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);

export function setToken(token, rememberMe = true) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('Login did not return an authentication token.');
  }
  clearToken();
  (rememberMe ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
}

function redirectToLogin() {
  if (typeof window === 'undefined' || window.location.hash.startsWith('#/login')) return;
  window.location.hash = '/login';
}

async function performApiRequest(path, options = {}) {
  const { authenticated = false, ...fetchOptions } = options;
  const headers = { Accept: 'application/json', ...fetchOptions.headers };

  const token = authenticated ? getToken() : null;
  if (authenticated && !token) {
    redirectToLogin();
    const error = new Error('Authentication token is required.');
    error.status = 401;
    throw error;
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (fetchOptions.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const url = `${API_BASE_URL}${path}`;
  const response = await fetch(url, { ...fetchOptions, headers, credentials: 'omit' });
  const data = await response.json().catch(() => ({ success: false }));

  if (!response.ok || !data.success) {
    if (authenticated && response.status === 401) {
      clearToken();
      redirectToLogin();
    }
    const error = new Error(data.message || 'Request failed');
    error.status = response.status;
    error.payload = data;
    throw error;
  }
  return data;
}

// React StrictMode and shared dashboard widgets can request the same resource
// during one render. Reuse the in-flight GET so one refresh makes one request.
export function apiRequest(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  if (method !== 'GET') return performApiRequest(path, options);
  const token = options.authenticated ? getToken() || '' : '';
  const key = `${API_BASE_URL}${path}:${token}`;
  if (pendingGets.has(key)) return pendingGets.get(key);
  const request = performApiRequest(path, options).finally(() => {
    if (pendingGets.get(key) === request) pendingGets.delete(key);
  });
  pendingGets.set(key, request);
  return request;
}
