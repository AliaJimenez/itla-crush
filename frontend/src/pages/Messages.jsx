import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icons.jsx';
import { useNotifications } from '../notifications.jsx';
import { useToast } from '../toast.jsx';
import { timeAgo, useTick } from '../util.js';
import PageHeader from '../components/PageHeader.jsx';

const CONTEXT = {
  match: 'Se eligieron en el Match Ciego',
  sent: 'Le enviaste una declaración',
  received: 'Te dedicó una declaración',
  chat: 'Conversación',
};

// Frases para romper el hielo según el origen de la conversación.
const ICEBREAKERS = {
  match: ['Vi que nos elegimos. Aún no me lo creo.', 'Hola. Dicen que los matches ciegos no se equivocan.', '¿Te invito un café esta semana?'],
  received: ['Leí tu declaración y me sacó una sonrisa.', 'Gracias por atreverte a decírmelo.', '¿Y si nos tomamos un café?'],
  sent: ['Hola, soy quien te escribió aquella declaración.', 'No quería quedarme con las ganas de hablarte.', '¿Me dejas conocerte un poco más?'],
  secret: ['No sé quién eres, pero tus palabras me llegaron.', '¿Me das una pista?', 'Gracias por lo que escribiste.'],
  hidden: ['Prefiero seguir siendo un misterio un rato más.', 'Solo quería que supieras que alguien piensa en ti.'],
};

const contextLabel = (c) => (c.partner.secret ? 'Te dedicó una declaración anónima' : CONTEXT[c.context]);

function dayLabel(iso) {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  return d.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
}
const hour = (iso) => new Date(iso).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });

function PartnerAvatar({ partner, size = 46 }) {
  const initials = partner.displayName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className={`p-avatar ${partner.secret ? 'secret' : ''}`} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {partner.avatar ? <img src={partner.avatar} alt="" /> : partner.secret ? <Icon name="mask" size={size * 0.55} /> : initials}
    </span>
  );
}

function Thread({ id, onActivity, onBack }) {
  const toast = useToast();
  const { refreshChats } = useNotifications();
  const [conv, setConv] = useState(null);
  const [items, setItems] = useState([]);
  const [seen, setSeen] = useState(0);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [missing, setMissing] = useState(false);
  const lastId = useRef(0);
  const box = useRef(null);
  const stick = useRef(true); // pegado al final mientras no se haya subido a leer

  const poll = useCallback(
    async (first) => {
      try {
        const r = await api(`/chats/${id}/messages`, { query: first ? {} : { after: lastId.current } });
        setConv(r.conversation);
        setSeen(r.seenUpTo);
        if (r.items.length) {
          lastId.current = r.items[r.items.length - 1].id;
          setItems((old) => (first ? r.items : [...old, ...r.items.filter((m) => !old.some((o) => o.id === m.id))]));
          if (!first) onActivity?.();
        }
        refreshChats();
      } catch (e) {
        if (first) setMissing(true);
      }
    },
    [id, onActivity, refreshChats],
  );

  useEffect(() => {
    poll(true);
    const t = setInterval(() => { if (!document.hidden) poll(false); }, 3000);
    return () => clearInterval(t);
  }, [poll]);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items, conv]);

  async function send(body = text) {
    const msg = body.trim();
    if (!msg || sending) return;
    setSending(true);
    try {
      const m = await api(`/chats/${id}/messages`, { method: 'POST', body: { body: msg } });
      lastId.current = Math.max(lastId.current, m.id);
      setItems((old) => (old.some((o) => o.id === m.id) ? old : [...old, m]));
      setText('');
      stick.current = true;
      onActivity?.();
    } catch (e) {
      toast(e.details?.body || e.message, 'error');
    } finally {
      setSending(false);
    }
  }

  async function reveal() {
    try {
      setConv(await api(`/chats/${id}/reveal`, { method: 'POST' }));
      toast('Ahora sabe que eres tú');
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  if (missing) return <p className="empty">No encontramos esta conversación.</p>;
  if (!conv) return <p className="muted pad">Abriendo la conversación…</p>;

  const kind = conv.partner.secret ? 'secret' : conv.hiddenFromThem ? 'hidden' : conv.context;
  const lastMine = [...items].reverse().find((m) => m.mine);

  let day = '';
  return (
    <>
      <header className="thread-head">
        <button className="thread-back" onClick={onBack} aria-label="Volver a mis conversaciones"><Icon name="back" size={26} /></button>
        <PartnerAvatar partner={conv.partner} />
        <div className="thread-who">
          <span className="thread-name">{conv.partner.displayName}</span>
          <span className="thread-context">{contextLabel(conv)}{conv.partner.username && ` · @${conv.partner.username}`}</span>
        </div>
      </header>

      {conv.partner.secret && (
        <p className="thread-note">
          <Icon name="mask" size={16} /> No sabes quién es. Si quiere, podrá revelarte su identidad más adelante.
        </p>
      )}
      {conv.hiddenFromThem && !conv.partner.secret && (
        <p className="thread-note">
          <Icon name="mask" size={16} /> Esta persona no sabe que eres tú.
          <button className="link" onClick={reveal}>Revelar mi identidad</button>
        </p>
      )}

      <div
        className="thread-body"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {items.length === 0 && (
          <div className="thread-empty">
            <Icon name="heart" size={46} className="beat" />
            <p className="script">Cada historia empieza con un hola</p>
            <div className="chips">
              {(ICEBREAKERS[kind] ?? ICEBREAKERS.received).map((t) => (
                <button key={t} className="chip-btn" onClick={() => send(t)}>{t}</button>
              ))}
            </div>
          </div>
        )}
        {items.map((m) => {
          const label = dayLabel(m.createdAt);
          const showDay = label !== day;
          day = label;
          return (
            <div key={m.id} className="msg-wrap">
              {showDay && <div className="day-sep"><span>{label}</span></div>}
              <div className={`msg ${m.mine ? 'mine' : 'theirs'}`}>
                <p>{m.body}</p>
                <span className="msg-time">{hour(m.createdAt)}</span>
              </div>
              {m.mine && lastMine?.id === m.id && seen >= m.id && <div className="seen">Visto</div>}
            </div>
          );
        })}
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          maxLength={1000}
          placeholder="Escribe algo bonito…"
          aria-label="Mensaje"
        />
        <button className="send" disabled={!text.trim() || sending} aria-label="Enviar mensaje"><Icon name="send" size={22} /></button>
      </form>
    </>
  );
}

export default function Messages() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  useTick();

  const load = useCallback(async () => {
    try {
      setData(await api('/chats'));
    } catch (e) {
      if (e.status !== 401) setData((d) => d ?? { items: [], suggestions: [] });
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 8000);
    return () => clearInterval(t);
  }, [load]);

  async function start(body) {
    try {
      const c = await api('/chats', { method: 'POST', body });
      await load();
      navigate(`/mensajes/${c.id}`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  return (
    <>
      <PageHeader eyebrow="Conectar" title="Mensajes" compact />
      <div className={`chat-shell ${id ? 'has-active' : ''}`}>
        <aside className="chat-list">
          {data === null && <p className="muted pad">Cargando…</p>}

          {data?.items.length > 0 && (
            <ul>
              {data.items.map((c) => (
                <li key={c.id}>
                  <Link to={`/mensajes/${c.id}`} className={`chat-item ${String(c.id) === id ? 'active' : ''} ${c.unread ? 'unread' : ''}`}>
                    <PartnerAvatar partner={c.partner} />
                    <span className="chat-item-main">
                      <span className="chat-item-top">
                        <b>{c.partner.displayName}</b>
                        {c.last && <small>{timeAgo(c.last.createdAt)}</small>}
                      </span>
                      <span className="chat-item-last">
                        {c.last ? `${c.last.mine ? 'Tú: ' : ''}${c.last.body}` : contextLabel(c)}
                      </span>
                    </span>
                    {c.unread > 0 && <span className="nav-badge">{c.unread}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {data?.suggestions.length > 0 && (
            <section className="suggest">
              <h2>Empieza una conversación</h2>
              <p className="muted">Personas con las que ya tienes una historia.</p>
              <ul>
                {data.suggestions.map((s) => (
                  <li key={s.kind === 'user' ? `u${s.userId}` : `d${s.declarationId}`} className="suggest-item">
                    {s.kind === 'user' ? (
                      <PartnerAvatar partner={{ displayName: s.displayName, avatar: s.avatar }} size={40} />
                    ) : (
                      <PartnerAvatar partner={{ displayName: 'Admirador secreto', secret: true }} size={40} />
                    )}
                    <span className="suggest-main">
                      <b>{s.kind === 'user' ? s.displayName : 'Un admirador secreto'}</b>
                      <small>
                        {s.kind === 'user' ? (s.anonymous ? 'Le enviaste una declaración anónima' : CONTEXT[s.context]) : `«${s.snippet}${s.snippet.length >= 90 ? '…' : ''}»`}
                      </small>
                    </span>
                    <button
                      className="btn btn-wine"
                      onClick={() => start(s.kind === 'user' ? { userId: s.userId } : { declarationId: s.declarationId })}
                    >
                      {s.kind === 'user' && s.context !== 'received' ? (s.anonymous ? 'En secreto' : 'Escribir') : 'Responder'}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data && data.items.length === 0 && data.suggestions.length === 0 && (
            <div className="chat-none">
              <Icon name="mail" size={38} />
              <p>Aquí aparecerán las personas con las que puedas hablar.</p>
              <p className="muted">
                Se desbloquea una conversación cuando hacen <Link to="/match">match</Link>, cuando le{' '}
                <Link to="/confesar">envías una declaración</Link> a alguien o cuando recibes una.
              </p>
            </div>
          )}
        </aside>

        <section className="chat-pane">
          {id ? (
            <Thread key={id} id={id} onActivity={load} onBack={() => navigate('/mensajes')} />
          ) : (
            <div className="chat-placeholder">
              <Icon name="heart" size={64} className="beat" />
              <p className="script">Dilo con tus palabras</p>
              <p className="muted">Elige una conversación para seguir escribiendo.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
