import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../toast.jsx';
import { timeAgo } from '../util.js';
import Icon from './Icons.jsx';
import UserMark from './UserMark.jsx';

export default function Comments({ declarationId, onCountChange }) {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let alive = true;
    api(`/declarations/${declarationId}/comments`)
      .then((r) => alive && setItems(r.items))
      .catch((e) => alive && (toast(e.message, 'error'), setItems([])));
    return () => { alive = false; };
  }, [declarationId, toast]);

  async function submit(e) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const c = await api(`/declarations/${declarationId}/comments`, { method: 'POST', body: { body: text } });
      setItems((list) => [...list, c]);
      setText('');
      onCountChange(+1);
    } catch (err) {
      toast(err.details?.body || err.message, 'error');
    } finally {
      setSending(false);
    }
  }

  async function remove(c) {
    try {
      await api(`/declarations/${declarationId}/comments/${c.id}`, { method: 'DELETE' });
      setItems((list) => list.filter((x) => x.id !== c.id));
      onCountChange(-1);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <section className="comments" aria-label="Comentarios">
      {items === null && <p className="comments-note">Cargando comentarios…</p>}
      {items?.length === 0 && <p className="comments-note">Nadie ha comentado todavía. ¡Sé el primero!</p>}
      {items?.length > 0 && (
        <ul className="comment-list">
          {items.map((c) => (
            <li key={c.id} className="comment">
              <UserMark username={c.author.username} avatar={c.isMine ? user?.avatar : c.author.avatarUrl} size={32} />
              <div className="comment-bubble">
                <div className="comment-top">
                  <b>@{c.author.username}</b>
                  <span className="muted">{timeAgo(c.createdAt)}</span>
                  {c.isMine && (
                    <button type="button" className="icon-btn ghost tiny" onClick={() => remove(c)} aria-label="Borrar comentario" title="Borrar comentario">
                      <Icon name="trash" size={16} />
                    </button>
                  )}
                </div>
                <p>{c.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {user ? (
        <form className="comment-form" onSubmit={submit}>
          <UserMark username={user.username} avatar={user.avatar} size={32} />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escribe un comentario…"
            maxLength={500}
            aria-label="Comentario"
          />
          <button className="send sm" disabled={!text.trim() || sending} aria-label="Enviar comentario">
            <Icon name="send" size={18} />
          </button>
        </form>
      ) : (
        <p className="comments-note"><Link to="/login">Inicia sesión</Link> para comentar.</p>
      )}
    </section>
  );
}
