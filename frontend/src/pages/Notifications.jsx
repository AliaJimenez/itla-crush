import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import UserMark from '../components/UserMark.jsx';
import { SkeletonCards } from '../components/DeclarationCard.jsx';
import { useNotifications } from '../notifications.jsx';
import { useToast } from '../toast.jsx';
import { REACTIONS, timeAgo, useTick } from '../util.js';
import PageHeader from '../components/PageHeader.jsx';

// Texto e insignia de cada tipo. El nombre va aparte (en negrita) para poder resaltarlo.
function describe(n) {
  switch (n.type) {
    case 'declaration':
      return { badge: '💌', tone: 'rose', text: 'te dedicó una declaración' };
    case 'reaction': {
      const r = REACTIONS.find((x) => x.type === n.detail);
      return { badge: r?.emoji ?? '❤️', tone: 'wine', text: `reaccionó a tu declaración${r ? ` con «${r.label}»` : ''}` };
    }
    case 'comment':
      return { badge: '💬', tone: 'gold', text: 'comentó en una declaración' };
    case 'match':
      return { badge: '💘', tone: 'match', text: '¡es un match! Se eligieron mutuamente' };
    default:
      return { badge: '🔔', tone: 'rose', text: 'tienes una novedad' };
  }
}

// Agrupa por día: Hoy, Ayer, Esta semana y Antes.
function groupOf(iso) {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(new Date(iso))) / 86400000);
  if (diff <= 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  if (diff < 7) return 'Esta semana';
  return 'Antes';
}

export default function Notifications() {
  const toast = useToast();
  const navigate = useNavigate();
  const { unread, setUnread } = useNotifications();
  const [items, setItems] = useState(null);
  const [onlyUnread, setOnlyUnread] = useState(false);
  useTick();

  const load = useCallback(() => {
    api('/notifications')
      .then((r) => setItems(r.items))
      .catch((e) => toast(e.message, 'error'));
  }, [toast]);

  // Se recarga al entrar y cada vez que cambia el contador (llegó algo nuevo).
  useEffect(load, [load, unread]);

  async function open(n) {
    if (!n.read) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      api(`/notifications/${n.id}/read`, { method: 'POST' }).then((r) => setUnread(r.unread)).catch(() => {});
    }
    navigate(n.type === 'match' ? '/match' : `/declaracion/${n.declarationId}`);
  }

  async function readAll() {
    try {
      const r = await api('/notifications/read-all', { method: 'POST' });
      setUnread(r.unread);
      setItems((list) => list.map((x) => ({ ...x, read: true })));
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  const shown = items?.filter((n) => !onlyUnread || !n.read) ?? null;
  const groups = [];
  for (const n of shown ?? []) {
    const g = groupOf(n.createdAt);
    if (groups.at(-1)?.title !== g) groups.push({ title: g, items: [] });
    groups.at(-1).items.push(n);
  }

  return (
    <>
      <PageHeader eyebrow="Actividad" title="Notificaciones" subtitle="Reacciones, comentarios, declaraciones y matches." />
      <div className="notif-head">
        <div className="seg" role="group" aria-label="Mostrar">
          <button type="button" className={!onlyUnread ? 'on' : ''} aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>Todas</button>
          <button type="button" className={onlyUnread ? 'on' : ''} aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>
            Sin leer{unread > 0 && <span className="seg-count">{unread}</span>}
          </button>
        </div>
        {unread > 0 && (
          <button className="btn btn-plain btn-sm" onClick={readAll}>✓ Marcar todas como leídas</button>
        )}
      </div>

      {shown === null && <SkeletonCards count={2} />}
      {shown?.length === 0 && (
        <div className="empty">
          <span className="empty-icon" aria-hidden="true">{onlyUnread ? '✨' : '🔔'}</span>
          <p>
            {onlyUnread
              ? 'Estás al día: no tienes nada sin leer.'
              : 'Aún no tienes notificaciones. Cuando alguien se te declare, reaccione o comente, aparecerá aquí.'}
          </p>
        </div>
      )}

      {groups.map((g) => (
        <section key={g.title} className="notif-group">
          <h2 className="notif-day">{g.title}</h2>
          <ul className="notifs">
            {g.items.map((n) => {
              const { badge, tone, text } = describe(n);
              return (
                <li key={n.id}>
                  <button className={`notif ${n.read ? '' : 'unread'}`} onClick={() => open(n)}>
                    <span className="notif-avatar">
                      <UserMark username={n.actor?.username} anonymous={!n.actor} avatar={n.actor?.avatarUrl} size={46} />
                      <span className={`notif-badge tone-${tone}`} aria-hidden="true">{badge}</span>
                    </span>
                    <span className="notif-body">
                      <span><b>{n.actor ? `@${n.actor.username}` : 'Alguien en secreto'}</b> {text}</span>
                      {n.snippet && <em>«{n.snippet}{n.snippet.length >= 90 ? '…' : ''}»</em>}
                      <small>{timeAgo(n.createdAt)}</small>
                    </span>
                    {!n.read && <span className="dot" role="img" aria-label="Sin leer" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
