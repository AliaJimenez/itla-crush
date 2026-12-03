import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useNotifications } from '../notifications.jsx';
import Avatar from './Avatar.jsx';
import { SkeletonCards } from './DeclarationCard.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import Icon from './Icons.jsx';
import Logo from './Logo.jsx';
import RightRail from './RightRail.jsx';
import { useMedia } from '../util.js';

// Menú agrupado por intención. `also` marca rutas que cuentan como la misma entrada (pestañas).
const GROUPS = [
  {
    title: 'Descubrir',
    guest: true,
    links: [
      { to: '/', label: 'Muro público', icon: 'home', end: true },
      { to: '/explorar', label: 'Explorar', icon: 'compass' },
    ],
  },
  {
    title: 'Mi buzón',
    links: [
      { to: '/recibidas', label: 'Recibidas', icon: 'inbox', also: ['/privadas'] },
      { to: '/enviadas', label: 'Enviadas', icon: 'send' },
    ],
  },
  {
    title: 'Conectar',
    links: [
      { to: '/mensajes', label: 'Mensajes', icon: 'chat', badge: 'chats' },
      { to: '/match', label: 'Match Ciego', icon: 'heartOutline' },
      { to: '/notificaciones', label: 'Notificaciones', icon: 'bell', badge: 'unread' },
    ],
  },
];

// Pantallas de lectura que llevan la columna derecha (termómetro, ranking, match).
const RAIL_SECTIONS = new Set(['', 'recibidas', 'enviadas', 'declaracion']);

const LEAVE_MS = 170;

// Transición entre pantallas: la actual se desvanece y la nueva entra deslizándose. Se anima solo al
// cambiar de sección (/mensajes -> /mensajes/3, /declaracion/1 -> /declaracion/2 o las pestañas del
// buzón no cuentan: es la misma pantalla).
const ALIASES = { privadas: 'recibidas' };
const sectionOf = (pathname) => {
  const s = pathname.split('/')[1] || '';
  return ALIASES[s] ?? s;
};

function PageTransition() {
  const { pathname } = useLocation();
  const outlet = useOutlet();
  const section = sectionOf(pathname);
  const [shown, setShown] = useState({ section, node: outlet });
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (section === shown.section) return undefined;
    setLeaving(true);
    const t = setTimeout(() => {
      window.scrollTo(0, 0);
      setShown({ section, node: outlet });
      setLeaving(false);
      // Lector de pantalla y teclado: el foco pasa al título de la pantalla nueva (que la anuncia).
      // Espera a que la pantalla diferida termine de cargar y no le roba el foco a un campo con autofocus.
      let tries = 0;
      const focusTitle = () => {
        const h1 = document.querySelector('#contenido h1');
        if (!h1 && ++tries < 20) return setTimeout(focusTitle, 100);
        const active = document.activeElement;
        if (h1 && (!active || active === document.body || !active.closest('#contenido'))) h1.focus({ preventScroll: true });
        return undefined;
      };
      requestAnimationFrame(focusTitle);
    }, LEAVE_MS);
    return () => clearTimeout(t);
    // Solo reacciona al cambio de sección; `outlet` es un elemento nuevo en cada render.
  }, [section]); // eslint-disable-line react-hooks/exhaustive-deps

  // Misma sección: contenido en vivo. Sección nueva: se muestra la anterior mientras sale.
  const node = section === shown.section ? outlet : shown.node;
  return (
    <div key={shown.section} className={`page ${leaving ? 'leaving' : 'entering'}`}>
      <ErrorBoundary>
        <Suspense fallback={<SkeletonCards count={2} />}>{node}</Suspense>
      </ErrorBoundary>
    </div>
  );
}

const fmt = (n) => (n > 99 ? '99+' : n);
const Badge = ({ n, label }) => (n > 0 ? <span className="nav-badge" aria-label={label}>{fmt(n)}</span> : null);

export default function Layout() {
  const { user, logout } = useAuth();
  const { unread, unreadChats } = useNotifications();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false); // menú completo en móvil
  const counts = { unread, chats: unreadChats };
  const wide = useMedia('(min-width: 1240px)');
  const reading = RAIL_SECTIONS.has(sectionOf(pathname)); // columna de lectura angosta
  const rail = wide && reading;

  // En móvil el menú se cierra al navegar o con Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const isActive = (l) => (navActive) => (navActive.isActive || l.also?.includes(pathname) ? 'active' : undefined);

  return (
    <div className={`shell ${reading ? 'with-rail' : ''}`}>
      <a href="#contenido" className="skip-link">Saltar al contenido</a>
      {/* Móvil: logo y campana arriba; navegación principal abajo. */}
      <header className="topbar">
        <Link to="/" aria-label="Ir al muro público"><Logo size="sm" /></Link>
        {user ? (
          <Link to="/notificaciones" className="topbar-icon" aria-label={`Notificaciones${unread ? `: ${unread} sin leer` : ''}`}>
            <Icon name="bell" size={24} />
            <Badge n={unread} />
          </Link>
        ) : (
          <Link to="/login" className="btn btn-light btn-sm">Entrar</Link>
        )}
      </header>

      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Menú">
        <button className="sidebar-close" onClick={() => setOpen(false)} aria-label="Cerrar menú">
          <Icon name="close" size={24} />
        </button>

        {user ? (
          <>
            <Link to="/" className="sidebar-logo" aria-label="Ir al muro público"><Logo size="sm" /></Link>
            <Link to="/perfil" className="me" title="Editar perfil">
              <Avatar user={user} size={46} />
              <span className="me-text">
                <b>{user.firstName} {user.lastName}</b>
                <small>@{user.username}</small>
              </span>
              <Icon name="pen" size={16} className="me-edit" />
            </Link>
            <Link to="/confesar" className="btn btn-light cta-confess">
              <Icon name="pen" size={18} /> Hacer confesión
            </Link>
          </>
        ) : (
          <div className="guest-box">
            <Logo size="md" />
            <p className="guest-note">Únete para recibir declaraciones privadas y confesar tu amor.</p>
            <Link to="/login" className="btn btn-light">Iniciar sesión</Link>
            <Link to="/register" className="btn btn-ghost">Registrarme</Link>
          </div>
        )}

        <nav className="menu">
          {GROUPS.filter((g) => user || g.guest).map((g) => (
            <div key={g.title} className="menu-group">
              <span className="menu-title">{g.title}</span>
              {g.links.map((l) => (
                <NavLink key={l.to} to={l.to} end={l.end} className={isActive(l)}>
                  <Icon name={l.icon} size={20} />
                  <span>{l.label}</span>
                  {l.badge && <Badge n={counts[l.badge]} />}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {user && (
          <button
            className="logout"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            <Icon name="logout" size={18} /> Cerrar sesión
          </button>
        )}
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}

      <div className="main">
        <main className="content" id="contenido" tabIndex={-1}>
          <PageTransition />
        </main>
        {rail && <RightRail />}
      </div>

      <nav className="tabbar" aria-label="Navegación principal">
        <NavLink to="/" end>
          <Icon name="home" size={24} />
          <span>Muro</span>
        </NavLink>
        <NavLink to="/explorar">
          <Icon name="compass" size={24} />
          <span>Explorar</span>
        </NavLink>
        <NavLink to="/confesar" className="tab-cta">
          <span className="tab-cta-btn"><Icon name="pen" size={24} /></span>
          <span>Confesar</span>
        </NavLink>
        {user ? (
          <NavLink to="/mensajes">
            <span className="tab-icon">
              <Icon name="chat" size={24} />
              <Badge n={unreadChats} />
            </span>
            <span>Mensajes</span>
          </NavLink>
        ) : (
          <NavLink to="/login">
            <Icon name="person" size={24} />
            <span>Entrar</span>
          </NavLink>
        )}
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} className={open ? 'active' : undefined}>
          <Icon name="menu" size={24} />
          <span>Más</span>
        </button>
      </nav>
    </div>
  );
}
