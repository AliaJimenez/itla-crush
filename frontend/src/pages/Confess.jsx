import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../toast.jsx';
import DeclarationCard from '../components/DeclarationCard.jsx';
import { IDEAS, INTENSITY, intensityOf } from '../util.js';
import Rain from '../components/Rain.jsx';
import PageHeader from '../components/PageHeader.jsx';
import RecipientPicker, { OTHER } from '../components/RecipientPicker.jsx';
const MAX = 2000;

export default function Confess() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [recipient, setRecipient] = useState('');
  const [otherName, setOtherName] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [intensity, setIntensity] = useState(3);
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false); // enviada: celebración antes de navegar
  const lastIdea = useRef('');

  useEffect(() => {
    api('/users').then((r) => setUsers(r.items.filter((u) => u.id !== user.id))).catch((e) => toast(e.message, 'error'));
  }, [user.id, toast]);

  const recipientLabel = useMemo(() => {
    if (recipient === OTHER) return { userId: null, username: null, name: otherName.trim() || 'Tu crush' };
    const u = users.find((x) => String(x.id) === recipient);
    return u ? { userId: u.id, username: u.username, name: u.displayName } : { userId: null, username: null, name: 'Tu crush' };
  }, [recipient, otherName, users]);

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!recipient) next.recipient = 'Elige a quién va dirigida';
    else if (recipient === OTHER && !otherName.trim()) next.recipient = 'Escribe el nombre de tu crush';
    if (!body.trim()) next.body = 'Escribe tu declaración';
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await api('/declarations', {
        method: 'POST',
        body: {
          ...(recipient === OTHER ? { recipientName: otherName.trim() } : { recipientUserId: Number(recipient) }),
          body,
          isPublic,
          isAnonymous,
          intensity,
        },
      });
      toast('¡Declaración enviada! 💌');
      setDone(true);
      setTimeout(() => navigate(isPublic ? '/' : '/enviadas'), 1900);
    } catch (err) {
      setErrors(err.details || {});
      if (!Object.keys(err.details || {}).length) toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  // "Inspírame": sugiere una frase acorde a la intensidad elegida.
  function inspire() {
    // Una sola sugerencia a la vez: al pedir otra se quita la anterior (si sigue en el texto) y se pone la nueva.
    // Se captura `prev` ahora: la función de setBody se ejecuta después, cuando lastIdea ya apunta a la nueva.
    const prev = lastIdea.current;
    const options = IDEAS[intensity].filter((x) => x !== prev);
    const idea = options[Math.floor(Math.random() * options.length)];
    lastIdea.current = idea;
    setBody((b) => {
      const rest = (prev ? b.replace(prev, '') : b).replace(/\n{3,}/g, '\n\n').trim();
      return rest ? `${rest}\n\n${idea}` : idea;
    });
  }

  const lvl = intensityOf(intensity);
  const preview = {
    id: 0,
    body: body.trim() || 'Aquí aparecerá tu declaración…',
    recipient: recipientLabel,
    isPublic,
    isAnonymous,
    intensity,
    author: isAnonymous ? null : { username: user.username, avatarUrl: user.avatar },
    reactions: {},
    reactionTotal: 0,
    commentCount: 0,
    myReaction: null,
    createdAt: new Date().toISOString(),
  };

  return (
    <>
      <PageHeader eyebrow="Escribir" title="Hacer una confesión" subtitle="Elige a quién, cuánto lo sientes y si lo firmas." />
      {done && <Rain emojis={[lvl.emoji, '💌', '❤️']} count={26} />}
      <div className="confess">
        <form className="form-card confess-form" onSubmit={submit} noValidate>
          <section className="step-sec">
            <h2 className="step-title"><span>1</span> ¿Para quién es?</h2>
            <RecipientPicker
              users={users}
              value={recipient}
              invalid={!!errors.recipient}
              onChange={(v, typed) => {
                setRecipient(v);
                if (v === OTHER && typed) setOtherName(typed);
              }}
            />
            {recipient === OTHER && (
              <label className="field-light slide-in">
                <span>Nombre de tu crush</span>
                <input value={otherName} onChange={(e) => setOtherName(e.target.value)} maxLength={100} autoFocus placeholder="¿Cómo se llama?" />
              </label>
            )}
            {errors.recipient && <small className="field-error dark">{errors.recipient}</small>}
          </section>

          <section className="step-sec">
            <h2 className="step-title">
              <span>2</span> Tu mensaje
              <button type="button" className="inspire" onClick={inspire} title="Sugiere una frase según la intensidad elegida">✨ Inspírame</button>
            </h2>
            <div className="field-light">
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={6}
                maxLength={MAX}
                placeholder="Dile lo que sientes…"
                aria-label="Declaración"
                aria-invalid={!!errors.body}
              />
              <small className={`counter ${body.length > MAX * 0.9 ? 'near' : ''}`}>{body.length}/{MAX}</small>
            </div>
            {errors.body && <small className="field-error dark">{errors.body}</small>}
          </section>

          <fieldset className="step-sec intensity" style={{ '--badge': lvl.color }}>
            <legend className="step-title"><span>3</span> ¿Qué tan intenso es?</legend>
            <div className="intensity-scale" role="radiogroup" aria-label="Intensidad">
              <span className="intensity-track" aria-hidden="true">
                <span className="intensity-progress" style={{ clipPath: `inset(0 ${100 - ((intensity - 1) / 4) * 100}% 0 0)` }} />
              </span>
              {INTENSITY.map((l) => (
                <label key={l.level} className={`intensity-stop ${intensity === l.level ? 'on' : ''} ${intensity > l.level ? 'past' : ''}`} style={{ '--c': l.color }}>
                  <input type="radio" name="intensity" value={l.level} checked={intensity === l.level} onChange={() => setIntensity(l.level)} />
                  <span className="intensity-dot" aria-hidden="true">{l.emoji}</span>
                  <span className="intensity-name">{l.name}</span>
                </label>
              ))}
            </div>
            <p className="intensity-desc" key={intensity}>
              <b>{lvl.emoji} {lvl.name}.</b> {lvl.desc}
            </p>
          </fieldset>

          <section className="step-sec">
            <h2 className="step-title"><span>4</span> ¿Cómo la envías?</h2>
            <div className="choice-row" role="radiogroup" aria-label="Visibilidad">
              <label className={`choice ${isPublic ? 'on' : ''}`}>
                <input type="radio" name="visibility" checked={isPublic} onChange={() => setIsPublic(true)} />
                <span className="choice-icon" aria-hidden="true">🌍</span>
                <b>Pública</b>
                <small>En el muro, para todo el ITLA.</small>
              </label>
              <label className={`choice ${!isPublic ? 'on' : ''}`}>
                <input type="radio" name="visibility" checked={!isPublic} onChange={() => setIsPublic(false)} />
                <span className="choice-icon" aria-hidden="true">✉️</span>
                <b>Carta privada</b>
                <small>Solo la lee quien la recibe.</small>
              </label>
            </div>
            {!isPublic && recipient === OTHER && (
              <p className="warn slide-in">
                ⚠️ «{otherName.trim() || 'Tu crush'}» no tiene cuenta, así que nadie más podrá leer esta carta privada
                (solo tú, en Enviadas). Si quieres que se vea, hazla pública.
              </p>
            )}
            <label className="switch">
              <input type="checkbox" role="switch" checked={isAnonymous} onChange={(e) => setIsAnonymous(e.target.checked)} />
              <span className="switch-ui" aria-hidden="true" />
              <span className="switch-text">
                <b>{isAnonymous ? '🎭 Anónima' : `Firmada como @${user.username}`}</b>
                <small>{isAnonymous ? 'Nadie sabrá que fuiste tú (pero podrán responderte en privado).' : 'Activa para enviarla sin tu nombre.'}</small>
              </span>
            </label>
          </section>

          <button className="btn btn-wine btn-block" disabled={busy || done}>{done ? '¡Enviada! 💘' : busy ? 'Enviando…' : 'Enviar declaración 💌'}</button>
        </form>

        <div className="preview">
          <p className="eyebrow preview-label">Vista previa</p>
          <DeclarationCard declaration={preview} preview variant={isPublic ? undefined : 'letter'} />
        </div>
      </div>
    </>
  );
}
