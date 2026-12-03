import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../toast.jsx';
import { intensityOf, resizeToAvatar } from '../util.js';
import CountUp from '../components/CountUp.jsx';
import Icon from '../components/Icons.jsx';
import { usePageTitle } from '../title.js';
import Avatar from '../components/Avatar.jsx';

function MyActivity() {
  const [s, setS] = useState(null);
  useEffect(() => {
    api('/stats/me').then(setS).catch(() => setS(false));
  }, []);
  if (!s) return null;
  const tiles = [
    ['📤', s.sent, s.sent === 1 ? 'enviada' : 'enviadas'],
    ['📥', s.received, s.received === 1 ? 'recibida' : 'recibidas'],
    ['😍', s.reactionsReceived, 'reacciones'],
    ['💬', s.commentsReceived, 'comentarios'],
    ['💘', s.matches, s.matches === 1 ? 'match' : 'matches'],
  ];
  const lvl = s.averageIntensitySent != null ? intensityOf(Math.round(s.averageIntensitySent)) : null;
  return (
    <section className="activity">
      <h2>Tu actividad</h2>
      <dl className="stat-strip">
        {tiles.map(([icon, n, label]) => (
          <div key={label}>
            <dt><span aria-hidden="true">{icon}</span> {label}</dt>
            <dd><CountUp value={n} /></dd>
          </div>
        ))}
      </dl>
      {lvl && (
        <p className="my-intensity" style={{ '--badge': lvl.color }}>
          <span className="my-intensity-emoji" aria-hidden="true">{lvl.emoji}</span>
          <span>
            Cuando confiesas, tu intensidad promedio es <b>{s.averageIntensitySent.toFixed(1)}/5</b>:{' '}
            <span className="badge">{lvl.name}</span>
          </span>
        </p>
      )}
    </section>
  );
}

export default function Profile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  // undefined = sin cambios, null = quitar, string = nueva imagen
  const [avatar, setAvatar] = useState(undefined);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const shownAvatar = avatar === undefined ? user.avatar : avatar;
  usePageTitle('Mi perfil');

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setAvatar(await resizeToAvatar(file));
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const body = { firstName, lastName, ...(avatar !== undefined && { avatar }) };
      const r = await api('/users/me', { method: 'PATCH', body });
      setUser(r.user);
      setAvatar(undefined);
      toast('Perfil actualizado');
    } catch (err) {
      setErrors(err.details || {});
      if (!Object.keys(err.details || {}).length) toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const dirty = avatar !== undefined || firstName !== user.firstName || lastName !== user.lastName;

  return (
    <>
      <header className="profile-cover">
        <div className="profile-banner" aria-hidden="true" />
        <div className="profile-id">
          <div className="profile-photo">
            <Avatar user={{ ...user, firstName, lastName, avatar: shownAvatar }} size={128} />
            <button
              type="button"
              className="photo-btn"
              onClick={() => fileRef.current.click()}
              aria-label="Cambiar foto de perfil"
              title="Cambiar foto"
            >
              <Icon name="camera" size={20} />
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onFile} />
          </div>
          <div className="profile-names">
            <h1 tabIndex={-1}>{firstName || user.firstName} {lastName || user.lastName}</h1>
            <span className="muted">@{user.username}</span>
          </div>
        </div>
        {(avatar !== undefined || shownAvatar) && (
          <div className="photo-note">
            {avatar !== undefined && <span className="chip">📸 Foto nueva sin guardar</span>}
            {shownAvatar && <button type="button" className="link" onClick={() => setAvatar(null)}>Quitar foto</button>}
            {avatar !== undefined && <button type="button" className="link" onClick={() => setAvatar(undefined)}>Deshacer</button>}
          </div>
        )}
        {errors.avatar && <small className="field-error dark">{errors.avatar}</small>}
      </header>

      <MyActivity />

      <form className="form-card profile-form" onSubmit={save}>
        <h2>Datos personales</h2>
        <div className="row">
          <label className="field-light">
            <span>Nombre</span>
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={60} autoComplete="given-name" />
            {errors.firstName && <small className="field-error dark">{errors.firstName}</small>}
          </label>
          <label className="field-light">
            <span>Apellido</span>
            <input value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={60} autoComplete="family-name" />
            {errors.lastName && <small className="field-error dark">{errors.lastName}</small>}
          </label>
        </div>
        <label className="field-light">
          <span>Usuario</span>
          <input value={`@${user.username}`} disabled />
          <small className="muted">El nombre de usuario no se puede cambiar.</small>
        </label>
        <div className="form-actions">
          <button className="btn btn-wine" disabled={busy || !dirty}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
          {dirty && !busy && <span className="muted">Tienes cambios sin guardar.</span>}
        </div>
      </form>
    </>
  );
}
