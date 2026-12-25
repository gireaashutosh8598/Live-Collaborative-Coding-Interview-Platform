import { createContext, useContext, useEffect, useMemo, useState } from 'react';

import {
  apiRequest,
  clearStoredToken,
  getStoredToken,
  storeToken
} from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    apiRequest('/api/v1/auth/me', { token })
      .then((result) => {
        if (active) {
          setUser(result.user);
        }
      })
      .catch(() => {
        clearStoredToken();
        if (active) {
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const value = useMemo(() => ({
    token,
    user,
    loading,
    async login(credentials) {
      const result = await apiRequest('/api/v1/auth/login', {
        method: 'POST',
        body: credentials
      });
      storeToken(result.accessToken);
      setToken(result.accessToken);
      setUser(result.user);
      return result;
    },
    async register(attributes) {
      const result = await apiRequest('/api/v1/auth/register', {
        method: 'POST',
        body: attributes
      });
      storeToken(result.accessToken);
      setToken(result.accessToken);
      setUser(result.user);
      return result;
    },
    logout() {
      clearStoredToken();
      setToken(null);
      setUser(null);
    }
  }), [loading, token, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return value;
}
