import axios from 'axios';
import { toast } from 'sonner';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // The department an admin is looking at (the server ignores this for everyone else)
    try { const d = localStorage.getItem('dept'); if (d) config.headers['X-Dept'] = d; } catch { /* ignore */ }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Handle response errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      
      // Prevent infinite reload loops on the login page
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    } else if (error.response?.data?.message) {
      // Avoid double-toasting if the component handles it
      if (window.location.pathname !== '/login') {
        toast.error(error.response.data.message);
      }
    } else {
      if (window.location.pathname !== '/login') {
        toast.error('An unexpected error occurred. Please try again.');
      }
    }
    return Promise.reject(error);
  }
);

export default api;
