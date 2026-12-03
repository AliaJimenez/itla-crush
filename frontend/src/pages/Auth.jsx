import { useCallback, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import { usePageTitle } from '../title.js';
import Logo, { Cupid } from '../components/Logo.jsx';

// Pantalla dividida: el panel vino se desliza de lado al alternar login/registro. Al entrar, se
// encoge hasta convertirse en la barra lateral del home mientras el panel blanco se expande.
const ENTER_MS = 850;

export function AuthShell() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const hold = useRef(false); // evita redirigir al home antes de que termine la animación

  // Ejecuta `action` (login, registro o nada) y, si sale bien, anima la salida hacia `to`.
  const enter = useCallback(
    async (action, to = '/') => {
      hold.current = true;
      try {
        if (action) await action();
      } catch (e) {
        hold.current = false;
        throw e;
      }
      setLeaving(true);
      await new Promise((r) => setTimeout(r, ENTER_MS));
      navigate(to, { replace: true });
    },
    [navigate],
  );

  if (user && !hold.current && !leaving) return <Navigate to="/" replace />;
  const mode = pathname === '/register' ? 'register' : 'login';

  return (
    <div className={`auth ${leaving ? 'leaving' : ''}`} data-mode={mode}>
      <section className="auth-panel auth-dark">
        <Outlet context={{ enter }} />
      </section>
      <section className="auth-panel auth-light">
        <Logo size="xl" />
        <p className="auth-tagline">Confiesa lo que sientes. En voz alta o en secreto.</p>
        <Cupid />
        <ul className="auth-features" aria-label="Qué puedes hacer">
          <li><span aria-hidden="true">💌</span> Declaraciones</li>
          <li><span aria-hidden="true">🎭</span> Anónimas</li>
          <li><span aria-hidden="true">💘</span> Match ciego</li>
        </ul>
        <Link
          to="/"
          className="auth-guest"
          onClick={(e) => {
            e.preventDefault();
            enter(null, '/');
          }}
        >
          Ver declaraciones públicas →
        </Link>
      </section>
    </div>
  );
}

// Campo sobre el panel vino: icono a la izquierda y, en las claves, botón para mostrarla.
function Field({ label, error, icon, type = 'text', ...props }) {
  const [show, setShow] = useState(false);
  const secret = type === 'password';
  return (
    <label className="field">
      <span>{label}</span>
      <span className="field-box">
        {icon && <Icon name={icon} size={18} />}
        <input {...props} type={secret && show ? 'text' : type} aria-invalid={!!error} />
        {secret && (
          <button
            type="button"
            className="field-eye"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? 'Ocultar clave' : 'Mostrar clave'}
            aria-pressed={show}
            title={show ? 'Ocultar clave' : 'Mostrar clave'}
          >
            <Icon name={show ? 'mask' : 'eye'} size={18} />
          </button>
        )}
      </span>
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

function useSubmit(action) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  async function run(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      await action();
    } catch (err) {
      setFields(err.details || {});
      setError(Object.keys(err.details || {}).length ? '' : err.message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, fields, run };
}

export function LoginForm() {
  const { login } = useAuth();
  const { enter } = useOutletContext();
  const { state } = useLocation();
  const [form, setForm] = useState({ username: '', password: '' });
  usePageTitle('Iniciar sesión');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const { busy, error, fields, run } = useSubmit(async () => {
    await enter(() => login(form), state?.from || '/');
  });

  return (
    <div className="auth-form-wrap" key="login">
      <header className="auth-head">
        <span className="auth-script">Bienvenido de vuelta</span>
        <h1>Iniciar sesión</h1>
      </header>
      <form onSubmit={run} className="auth-form">
        <Field label="Usuario" icon="person" value={form.username} onChange={set('username')} autoComplete="username" error={fields.username} autoFocus />
        <Field label="Clave" icon="lock" type="password" value={form.password} onChange={set('password')} autoComplete="current-password" error={fields.password} />
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-light" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
      <p className="auth-switch">¿Aún no tienes cuenta? <Link to="/register">Registrarme</Link></p>
    </div>
  );
}

export function RegisterForm() {
  const { register } = useAuth();
  const { enter } = useOutletContext();
  const [form, setForm] = useState({ username: '', firstName: '', lastName: '', password: '', confirm: '' });
  const [mismatch, setMismatch] = useState('');
  usePageTitle('Registrarme');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const { busy, error, fields, run } = useSubmit(async () => {
    if (form.password !== form.confirm) {
      setMismatch('Las claves no coinciden');
      return;
    }
    setMismatch('');
    const { confirm, ...body } = form;
    await enter(() => register(body), '/');
  });

  return (
    <div className="auth-form-wrap" key="register">
      <header className="auth-head">
        <span className="auth-script">Únete al ITLA Crush</span>
        <h1>Registrarme</h1>
      </header>
      <form onSubmit={run} className="auth-form">
        <Field label="Usuario" icon="person" value={form.username} onChange={set('username')} autoComplete="username" error={fields.username} autoFocus />
        <div className="row">
          <Field label="Nombre" value={form.firstName} onChange={set('firstName')} autoComplete="given-name" error={fields.firstName} />
          <Field label="Apellido" value={form.lastName} onChange={set('lastName')} autoComplete="family-name" error={fields.lastName} />
        </div>
        <Field label="Clave" icon="lock" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" error={fields.password} />
        <Field label="Repite la clave" icon="lock" type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" error={mismatch} />
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-light" disabled={busy}>{busy ? 'Creando cuenta…' : 'Crear cuenta'}</button>
      </form>
      <p className="auth-switch">¿Ya tienes cuenta? <Link to="/login">Iniciar sesión</Link></p>
    </div>
  );
}
