import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, getToken } from './api.js';
import { useAuth } from './auth.jsx';
import { useToast } from './toast.jsx';
import { setTitleCount } from './title.js';

const NotificationsContext = createContext({
  unread: 0,
  unreadChats: 0,
  refresh: () => {},
  refreshChats: () => {},
  setUnread: () => {},
});
export const useNotifications = () => useContext(NotificationsContext);

const POLL_MS = 15000;

// Mantiene al día los contadores (notificaciones y mensajes sin leer) y avisa cuando llega algo nuevo.
export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);
  const last = useRef(null); // null = aún no hay primera lectura (no avisar al cargar)
  const lastChats = useRef(null);
  const path = useRef(pathname);
  path.current = pathname;

  const refresh = useCallback(async () => {
    if (!getToken()) return;
    try {
      const { unread: n } = await api('/notifications/summary');
      if (last.current !== null && n > last.current) {
        const d = n - last.current;
        toast(`Tienes ${d} ${d === 1 ? 'notificación nueva' : 'notificaciones nuevas'}`, 'info');
      }
      last.current = n;
      setUnread(n);
    } catch {
      /* sin conexión: se reintenta en el siguiente ciclo */
    }
  }, [toast]);

  const refreshChats = useCallback(async () => {
    if (!getToken()) return;
    try {
      const { unread: n } = await api('/chats/summary');
      if (lastChats.current !== null && n > lastChats.current && !path.current.startsWith('/mensajes')) {
        toast('Tienes un mensaje nuevo', 'info');
      }
      lastChats.current = n;
      setUnreadChats(n);
    } catch {
      /* se reintenta */
    }
  }, [toast]);

  useEffect(() => {
    last.current = null;
    lastChats.current = null;
    if (!user) {
      setUnread(0);
      setUnreadChats(0);
      return undefined;
    }
    const tick = () => {
      if (document.hidden) return;
      refresh();
      refreshChats();
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [user?.id, refresh, refreshChats]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const total = unread + unreadChats;
    setTitleCount(total);
  }, [unread, unreadChats]);

  const setAndTrack = useCallback((n) => {
    last.current = n;
    setUnread(n);
  }, []);

  const value = useMemo(
    () => ({ unread, unreadChats, refresh, refreshChats, setUnread: setAndTrack }),
    [unread, unreadChats, refresh, refreshChats, setAndTrack],
  );
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
