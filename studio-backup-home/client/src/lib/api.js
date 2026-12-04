import axios from 'axios';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');
const KEY = 'studio.token';
let memory = null; // fallback when storage is blocked

export const getToken = () => { try { return localStorage.getItem(KEY) || memory; } catch { return memory; } };
export const setToken = (token) => {
  memory = token;
  try { if (token) localStorage.setItem(KEY, token); else localStorage.removeItem(KEY); } catch { /* ignore */ }
};

export const api = axios.create({ baseURL: `${API_URL}/api`, timeout: 60000 });
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(undefined, (error) => {
  const sent = error.config?.headers?.Authorization;
  if (error.response?.status === 401 && sent && sent === `Bearer ${getToken()}`) {
    setToken(null);
    window.dispatchEvent(new Event('studio:signed-out'));
  }
  error.userMessage = error.response?.data?.error || 'Cannot reach the server. Check your connection and try again.';
  error.fields = error.response?.data?.fields || {};
  return Promise.reject(error);
});
