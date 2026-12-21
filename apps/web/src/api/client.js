import { generateFingerprint } from '../utils/fingerprint.js';

// The API is served from the same origin as the app ("/api") in
// production. Set VITE_API_URL only when the frontend is hosted
// separately from the backend (e.g. https://api.example.com/api).
export const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

let cachedFingerprint = null;
export function getFingerprint() {
  if (!cachedFingerprint) cachedFingerprint = generateFingerprint();
  return cachedFingerprint;
}

const TOKEN_KEY = 'xrspectre_token';
const TAB_SESSION_KEY = 'xrspectre_tab_session';

// Testing aid: normally the token lives in localStorage and is shared by
// every tab, so signing in as another role in a second tab replaces the
// first tab's session. In dev builds (or with ?tabSession=1) each tab keeps
// its own token in sessionStorage instead, so you can stay signed in as
// different roles side by side. Production keeps the shared behaviour.
function isTabSessionEnabled() {
  try {
    if (sessionStorage.getItem(TAB_SESSION_KEY) === '1') return true;
    const enabled = import.meta.env.DEV
      || new URLSearchParams(window.location.search).has('tabSession');
    if (enabled) sessionStorage.setItem(TAB_SESSION_KEY, '1');
    return enabled;
  } catch {
    return false;
  }
}

function tokenStorage() {
  return isTabSessionEnabled() ? sessionStorage : localStorage;
}

export function getToken() {
  try { return tokenStorage().getItem(TOKEN_KEY); } catch { return null; }
}

export function setToken(token) {
  try {
    if (token) tokenStorage().setItem(TOKEN_KEY, token);
    else tokenStorage().removeItem(TOKEN_KEY);
  } catch { /* storage unavailable */ }
}

class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function authHeaders(path = '') {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (path.startsWith('/student/tests')) headers['X-Browser-Fingerprint'] = getFingerprint();
  return headers;
}

// AuthContext registers a handler here so an expired or revoked session
// signs the user out everywhere, instead of each page showing a 401 error.
let unauthorizedHandler = null;
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

async function errorFromResponse(response, { sentToken }) {
  if (response.status === 401 && sentToken) {
    setToken(null);
    unauthorizedHandler?.();
  }
  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;
  return new ApiError(data?.error || `Request failed (${response.status})`, response.status, data?.details);
}

async function request(path, { method = 'GET', body, auth = true, keepalive = false } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(auth ? authHeaders(path) : {}) };

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      keepalive,
    });
  } catch (networkErr) {
    throw new ApiError('Could not reach the server. Please check your connection.', 0, networkErr);
  }

  if (!response.ok) throw await errorFromResponse(response, { sentToken: Boolean(headers.Authorization) });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  return isJson ? await response.json().catch(() => null) : null;
}

// Downloads a file (PDF / XLSX / CSV) from an authenticated endpoint.
export async function downloadFile(path, filename) {
  const headers = authHeaders(path);
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { headers });
  } catch (networkErr) {
    throw new ApiError('Could not reach the server. Please check your connection.', 0, networkErr);
  }
  if (!response.ok) throw await errorFromResponse(response, { sentToken: Boolean(headers.Authorization) });

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
  delete: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
};

export { ApiError };
