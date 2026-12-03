import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => !!getToken());

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  // Restaura la sesión si hay un token guardado.
  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((r) => setUser(r.user))
      // Solo una sesión rechazada (401) borra el token; si el servidor está caído, se conserva para la próxima vez.
      .catch((e) => { if (e.status === 401) setToken(null); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    window.addEventListener('auth:expired', logout);
    return () => window.removeEventListener('auth:expired', logout);
  }, [logout]);

  const value = useMemo(() => {
    const start = ({ token, user }) => {
      setToken(token);
      setUser(user);
      return user;
    };
    return {
      user,
      loading,
      logout,
      setUser,
      login: (body) => api('/auth/login', { method: 'POST', body }).then(start),
      register: (body) => api('/auth/register', { method: 'POST', body }).then(start),
    };
  }, [user, loading, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
