import { api } from './client.js';

export const createTest = (payload) => api.post('/mentor/tests', payload);
export const listTests = () => api.get('/mentor/tests');
export const getTestDetails = (testId) => api.get(`/mentor/tests/${testId}`);
export const updateAudience = (testId, payload) => api.patch(`/mentor/tests/${testId}/audience`, payload);
export const addQuestion = (testId, payload) => api.post(`/mentor/tests/${testId}/questions`, payload);
export const updateQuestion = (testId, questionId, payload) => api.patch(`/mentor/tests/${testId}/questions/${questionId}`, payload);
export const removeQuestion = (testId, questionId) => api.delete(`/mentor/tests/${testId}/questions/${questionId}`);
export const scheduleTest = (testId, payload) => api.post(`/mentor/tests/${testId}/schedule`, payload);
export const reopenTest = (testId, payload) => api.post(`/mentor/tests/${testId}/reopen`, payload);
export const deleteTest = (testId) => api.delete(`/mentor/tests/${testId}`);
export const deleteAllTests = () => api.delete('/mentor/tests');
export const getTestStats = (testId) => api.get(`/mentor/tests/${testId}/stats`);
export const submitTestForReview = (testId, payload = {}) => api.post(`/mentor/tests/${testId}/submit`, payload);