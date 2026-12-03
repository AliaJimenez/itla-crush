import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../toast.jsx';
import { REACTIONS, intensityOf, timeAgo } from '../util.js';
import Comments from './Comments.jsx';
import Icon from './Icons.jsx';
import MoreMenu from './MoreMenu.jsx';
import ReactionButton from './ReactionButton.jsx';
import UserMark from './UserMark.jsx';

// Aplica una reacción en local (para que se vea al instante, antes de que responda el servidor).
function withReaction(d, type) {
  const reactions = { ...d.reactions };
  if (d.myReaction) {
    reactions[d.myReaction] = (reactions[d.myReaction] ?? 1) - 1;
    if (reactions[d.myReaction] <= 0) delete reactions[d.myReaction];
  }
  if (type) reactions[type] = (reactions[type] ?? 0) + 1;
  return { ...d, reactions, myReaction: type, reactionTotal: Object.values(reactions).reduce((a, b) => a + b, 0) };
}

// Los emojis más usados, apilados, y el total.
function ReactionSummary({ reactions, total }) {
  if (!total) return null;
  const used = REACTIONS.filter((r) => reactions[r.type] > 0).sort((a, b) => reactions[b.type] - reactions[a.type]);
  const detail = used.map((r) => `${r.emoji} ${reactions[r.type]}`).join('   ');
  return (
    <span className="react-summary" title={detail} aria-label={`${total} ${total === 1 ? 'reacción' : 'reacciones'}: ${detail}`}>
      <span className="react-stack" aria-hidden="true">
        {used.slice(0, 3).map((r) => <i key={r.type}>{r.emoji}</i>)}
      </span>
      {total}
    </span>
  );
}

// `preview` dibuja la tarjeta sin acciones (vista previa del formulario de confesión).
// `variant="letter"` la dibuja como carta de época (declaraciones privadas).
export default function DeclarationCard({ declaration: d, onChange, onDelete, preview = false, defaultOpen = false, variant, onSeal }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [showComments, setShowComments] = useState(defaultOpen);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const seq = useRef(0); // solo la última reacción pedida actualiza la tarjeta

  const lvl = intensityOf(d.intensity);
  const letter = variant === 'letter';
  const to = d.recipient.username ? `@${d.recipient.username}` : d.recipient.name;
  const received = !!user && d.recipient.userId === user.id && !d.isMine;
  // El destinatario puede responder en privado (aunque la declaración sea anónima) y el autor escribirle.
  const canWrite = !preview && (received || (d.isMine && !!d.recipient.userId));

  async function react(type) {
    if (!user) return toast('Inicia sesión para reaccionar', 'info');
    const before = d;
    const n = ++seq.current;
    onChange?.(withReaction(d, type));
    try {
      const updated = type
        ? await api(`/declarations/${d.id}/reaction`, { method: 'PUT', body: { type } })
        : await api(`/declarations/${d.id}/reaction`, { method: 'DELETE' });
      if (n === seq.current) onChange?.(updated);
    } catch (e) {
      if (n === seq.current) onChange?.(before);
      toast(e.message, 'error');
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await api(`/declarations/${d.id}`, { method: 'DELETE' });
      onDelete?.(d.id);
      toast('Declaración eliminada');
    } catch (e) {
      toast(e.message, 'error');
      setDeleting(false);
    }
  }

  async function share() {
    const url = `${window.location.origin}/declaracion/${d.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('🔗 Enlace copiado');
    } catch {
      toast(url, 'info');
    }
  }

  async function writeTo() {
    try {
      const c = await api('/chats', { method: 'POST', body: { declarationId: d.id } });
      navigate(`/mensajes/${c.id}`);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  const when = preview ? 'ahora' : <Link to={`/declaracion/${d.id}`} title="Abrir declaración">{timeAgo(d.createdAt)}</Link>;
  const hasMenu = d.isPublic || canWrite || onSeal || d.isMine;

  return (
    <article className={letter ? 'card letter' : `card level-${lvl.level}`} style={{ '--lvl': lvl.color }}>
      {letter ? (
        <>
          <div className="letter-date">
            {new Date(d.createdAt).toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric' })}
          </div>
          <div className="letter-to">Para {d.recipient.username ?? d.recipient.name},</div>
        </>
      ) : (
        <header className="card-head">
          <UserMark
            username={d.author?.username}
            anonymous={!d.author}
            avatar={d.author?.avatarUrl}
            size={44}
          />
          <div className="card-who">
            <span className="card-names">
              <b>{d.author ? `@${d.author.username}` : 'Anónimo'}</b>
              <span className="card-arrow" aria-label="para">→</span>
              <b>{to}</b>
            </span>
            <span className="card-sub">
              {when}
              <span className="badge" style={{ '--badge': lvl.color }} title={lvl.desc}>{lvl.emoji} {lvl.name}</span>
              {!d.isPublic && <span className="chip" title="Solo la ven su destinatario y su autor">🔒 Privada</span>}
            </span>
          </div>
          <span className="card-seal" title={`${lvl.name}: ${lvl.desc}`} key={lvl.level} aria-hidden="true">{lvl.emoji}</span>
        </header>
      )}

      <p className="card-body">{d.body}</p>

      {letter && (
        <div className="letter-sign">
          <div>
            <span className="script">Con cariño,</span>
            <span className="signature">{d.author?.username ?? 'Un admirador secreto'}</span>
          </div>
          <span className="letter-seal" style={{ '--seal': lvl.color }} title={`${lvl.name}: ${lvl.desc}`}>{lvl.emoji}</span>
        </div>
      )}

      {!preview && (
        <>
          <footer className="card-foot">
            <ReactionButton mine={d.myReaction} onReact={react} />
            <ReactionSummary reactions={d.reactions} total={d.reactionTotal} />
            <span className="foot-spacer" />
            {letter && <span className="foot-when">{when}</span>}
            <button
              type="button"
              className="act"
              onClick={() => setShowComments((s) => !s)}
              aria-expanded={showComments}
              aria-label={`Comentarios (${d.commentCount})`}
            >
              <Icon name="chat" size={18} />
              {d.commentCount > 0 && <span>{d.commentCount}</span>}
              <span className="act-label">{d.commentCount === 1 ? 'Comentario' : 'Comentarios'}</span>
            </button>
            {received && (
              <button type="button" className="act" onClick={writeTo} aria-label="Responder en privado" title="Responder en privado">
                <Icon name="reply" size={18} />
                <span className="act-label">Responder</span>
              </button>
            )}
            {hasMenu && (
              <MoreMenu label="Más opciones de la declaración">
                {(close) => (
                  <>
                    {d.isPublic && (
                      <button type="button" role="menuitem" className="more-item" onClick={() => { close(); share(); }}>
                        <Icon name="link" size={18} /> Copiar enlace
                      </button>
                    )}
                    {canWrite && (
                      <button type="button" role="menuitem" className="more-item" onClick={() => { close(); writeTo(); }}>
                        <Icon name="chat" size={18} /> {d.isMine ? 'Escribirle en privado' : 'Responder en privado'}
                      </button>
                    )}
                    {onSeal && (
                      <button type="button" role="menuitem" className="more-item" onClick={() => { close(); onSeal(); }}>
                        <Icon name="mail" size={18} /> Guardar en el sobre
                      </button>
                    )}
                    {d.isMine && (
                      <button type="button" role="menuitem" className="more-item danger" onClick={() => { close(); setConfirming(true); }}>
                        <Icon name="trash" size={18} /> Eliminar
                      </button>
                    )}
                  </>
                )}
              </MoreMenu>
            )}
          </footer>

          {confirming && (
            <div className="card-confirm" role="alertdialog" aria-label="Confirmar eliminación">
              <span>¿Eliminar esta declaración? No se puede deshacer.</span>
              <button type="button" className="btn btn-sm btn-plain" onClick={() => setConfirming(false)} disabled={deleting}>Cancelar</button>
              <button type="button" className="btn btn-sm btn-danger" onClick={remove} disabled={deleting} autoFocus>
                {deleting ? 'Eliminando…' : 'Eliminar'}
              </button>
            </div>
          )}

          {showComments && (
            <Comments
              declarationId={d.id}
              onCountChange={(delta) => onChange?.({ ...d, commentCount: d.commentCount + delta })}
            />
          )}
        </>
      )}
    </article>
  );
}

// Esqueleto con la forma de una tarjeta, mientras carga.
export function SkeletonCards({ count = 3 }) {
  return (
    <div className="skeletons" aria-busy="true" aria-label="Cargando declaraciones">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skel-card">
          <div className="skel-head">
            <span className="skel-circle" />
            <span className="skel-lines">
              <span className="skel-line w50" />
              <span className="skel-line w30" />
            </span>
          </div>
          <span className="skel-line" />
          <span className="skel-line w80" />
          <span className="skel-line w40" />
        </div>
      ))}
    </div>
  );
}

export function GuestHint() {
  return (
    <p className="hint">
      <Link to="/login">Inicia sesión</Link> para recibir declaraciones privadas, reaccionar y comentar.
    </p>
  );
}
