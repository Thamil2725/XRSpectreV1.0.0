import { api } from './client.js';

export const listRecords = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return api.get(`/admin/finance${qs ? '?' + qs : ''}`);
};
export const createRecord = (payload) => api.post('/admin/finance', payload);
export const markPaid = (id) => api.post(`/admin/finance/${id}/mark-paid`, {});
export const deleteRecord = (id) => api.delete(`/admin/finance/${id}`);