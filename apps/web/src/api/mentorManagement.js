import { api } from './client.js';

export const listMentors = () => api.get('/admin/mentors');
export const getMentor = (mentorId) => api.get(`/admin/mentors/${mentorId}`);
export const createMentor = (data) => api.post('/admin/mentors', data);
export const deleteMentor = (mentorId) => api.delete(`/admin/mentors/${mentorId}`);
export const updateMentorContract = (mentorId, data) => api.patch(`/admin/mentors/${mentorId}/contract`, data);
export const updateMentorContractById = (mentorId, contractId, data) => api.patch(`/admin/mentors/${mentorId}/contract/${contractId}`, data);
export const endMentorContract = (mentorId, contractId) => api.post(`/admin/mentors/${mentorId}/contract/${contractId}/end`, {});
