import { useAuth } from '../context/AuthContext';
import * as adminTests from './adminTests';
import * as mentorTests from './mentorTests';

export function useTestsApi() {
  const { user } = useAuth();
  return user?.role === 'MENTOR' ? mentorTests : adminTests;
}