import { createContext, useContext, useState, useEffect } from 'react';
import { getToken, setToken, setUnauthorizedHandler } from '../api/client.js';
import * as authApi from '../api/auth.js';

const HEARTBEAT_INTERVAL_MS = 60 * 1000;

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // { id, name, email, role }
  // Only wait for the server when there is a session to restore.
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  // Restore the session on refresh by asking the backend who the stored
  // token belongs to, rather than trusting a client-side JWT decode.
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    if (getToken()) {
      authApi.getMe()
        .then(setUser)
        .catch(() => setToken(null))
        .finally(() => setLoading(false));
    }
    return () => setUnauthorizedHandler(null);
  }, []);

  // Presence heartbeat ("last seen") while someone is signed in.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return undefined;
    const beat = () => authApi.sendHeartbeat().catch(() => {});
    beat();
    const timer = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [userId]);

  const login = async (credentials) => {
    const loggedInUser = await authApi.login(credentials);
    setUser(loggedInUser);
    return loggedInUser;
  };

  const signupStudent = async (payload) => {
    const newUser = await authApi.signupStudent(payload);
    setUser(newUser);
    return newUser;
  };

  const logout = () => {
    authApi.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signupStudent, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
