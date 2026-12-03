import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../toast.jsx';
import Rain from '../components/Rain.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Icon from '../components/Icons.jsx';
import UserMark from '../components/UserMark.jsx';
import { SkeletonCards } from '../components/DeclarationCard.jsx';

export default function Match() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [state, setState] = useState(null);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [celebrate, setCelebrate] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    Promise.all([api('/matches'), api('/users')])
      .then(([m, u]) => {
        setState(m);
        setUsers(u.items.filter((x) => x.id !== user.id));
      })
      .catch((e) => toast(e.message, 'error'));
  }, [user.id, toast]);

  const candidates = useMemo(() => {
    if (!state) return [];
    const picked = new Set(state.picks.map((p) => p.userId));
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => !picked.has(u.id))
      .filter((u) => !q || `${u.displayName} ${u.username}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [users, state, search]);

  async function pick(u) {
    try {
      const r = await api('/matches/picks', { method: 'POST', body: { userId: u.id } });
      setState(r);
      setSearch('');
      if (r.justMatched) {
        setCelebrate(true);
        setTimeout(() => setCelebrate(false), 3500);
        toast(`¡Es un match con ${u.displayName}! 💘`);
      } else {
        toast('Guardado en secreto 🤫');
      }
    } catch (e) {
      toast(e.details?.userId || e.message, 'error');
    }
  }

  async function write(userId) {
    try {
      const c = await api('/chats', { method: 'POST', body: { userId } });
      navigate(`/mensajes/${c.id}`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function unpick(p) {
    try {
      setState(await api(`/matches/picks/${p.userId}`, { method: 'DELETE' }));
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  if (!state) return <SkeletonCards count={2} />;
  const slots = Array.from({ length: state.maxPicks }, (_, i) => state.picks[i] ?? null);
  const full = state.picks.length >= state.maxPicks;

  return (
    <>
      <PageHeader eyebrow="Conectar" title="Match Ciego" subtitle="Nadie sabrá a quién elegiste… a menos que esa persona también te elija a ti." />
      {celebrate && <Rain emojis={['💘', '❤️', '💞']} count={24} />}

      <ol className="how">
        <li><span aria-hidden="true">🤫</span><b>Elige en secreto</b><small>Hasta {state.maxPicks} personas.</small></li>
        <li><span aria-hidden="true">💞</span><b>Si te elige también…</b><small>La elección tiene que ser mutua.</small></li>
        <li><span aria-hidden="true">💌</span><b>¡Es un match!</b><small>Ambos lo ven y pueden escribirse.</small></li>
      </ol>

      {state.matches.length > 0 && (
        <section className="match-box">
          <h2>Tus matches</h2>
          <ul className="match-list">
            {state.matches.map((m) => (
              <li key={m.userId} className="match-item">
                <span className="match-pair" aria-hidden="true">
                  <UserMark username={user.username} avatar={user.avatar} size={48} />
                  <span className="match-heart">💘</span>
                  <UserMark username={m.username} avatar={m.avatarUrl} size={48} />
                </span>
                <span className="match-who"><b>{m.displayName}</b><span className="muted">@{m.username} también te eligió</span></span>
                <button className="btn btn-wine btn-sm match-write" onClick={() => write(m.userId)}>
                  <Icon name="chat" size={16} /> Escribir
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {state.admirersCount > 0 && (
        <p className="admirers">
          <span aria-hidden="true">👀</span>
          <span>
            <b>{state.admirersCount === 1 ? '1 persona te ha elegido' : `${state.admirersCount} personas te han elegido`} en secreto.</b>{' '}
            ¿Será alguien de tu lista?
          </span>
        </p>
      )}

      <section>
        <h2 className="slots-title">
          Tus crushes secretos <span className="slots-count">{state.picks.length}/{state.maxPicks}</span>
        </h2>
        <ul className="slots">
          {slots.map((p, i) =>
            p ? (
              <li key={p.userId} className={`slot filled ${p.matched ? 'matched' : ''}`}>
                <UserMark username={p.username} avatar={p.avatarUrl} size={60} />
                <b className="slot-name">{p.displayName}</b>
                <span className="muted">@{p.username}</span>
                <span className={`chip ${p.matched ? 'chip-match' : ''}`}>{p.matched ? '💘 Match' : '🤫 En secreto'}</span>
                <button className="icon-btn ghost tiny slot-remove" onClick={() => unpick(p)} aria-label={`Quitar a ${p.displayName}`} title="Quitar">
                  <Icon name="close" size={16} />
                </button>
              </li>
            ) : (
              <li key={`empty-${i}`} className="slot empty">
                <button type="button" onClick={() => searchRef.current?.focus()} disabled={full}>
                  <span className="slot-plus" aria-hidden="true">+</span>
                  Espacio libre
                </button>
              </li>
            ),
          )}
        </ul>
      </section>

      {!full && (
        <section className="match-add">
          <h2>Añadir un crush</h2>
          <div className="search-box">
            <Icon name="search" size={18} />
            <input
              ref={searchRef}
              className="search"
              placeholder="Busca por nombre o @usuario…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar persona"
            />
          </div>
          <ul className="candidates">
            {candidates.map((u) => (
              <li key={u.id}>
                <UserMark username={u.username} avatar={u.avatarUrl} size={40} />
                <span className="picked-name"><b>{u.displayName}</b><span className="muted">@{u.username}</span></span>
                <button className="btn btn-plain btn-sm pick-btn" onClick={() => pick(u)} aria-label={`Elegir a ${u.displayName}`}>
                  <Icon name="heartOutline" size={16} /> Elegir
                </button>
              </li>
            ))}
            {candidates.length === 0 && <li className="muted candidates-empty">No hay resultados.</li>}
          </ul>
        </section>
      )}
    </>
  );
}
