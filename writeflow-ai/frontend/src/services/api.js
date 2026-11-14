import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Response interceptor for consistent error unwrapping
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const message = error.response?.data?.message || error.message || 'An unexpected error occurred.';
    return Promise.reject(new Error(message));
  }
);

export const blogApi = {
  generate: (payload) => api.post('/blog/generate', payload)
};

export const humanizeApi = {
  humanize: (payload) => api.post('/blog/humanize', payload)
};

export const auditApi = {
  analyze: (payload) => api.post('/blog/analyze', payload)
};

export const systemApi = {
  getHealth: () => api.get('/health')
};

export default api;
