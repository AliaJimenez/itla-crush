import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Feed from './components/Feed.jsx';

// Cada pantalla se descarga al abrirla (el muro, la más visitada, va en el paquete inicial).
const pages = {
  auth: () => import('./pages/Auth.jsx'),
  confess: () => import('./pages/Confess.jsx'),
  match: () => import('./pages/Match.jsx'),
  profile: () => import('./pages/Profile.jsx'),
  notifications: () => import('./pages/Notifications.jsx'),
  explore: () => import('./pages/Explore.jsx'),
  messages: () => import('./pages/Messages.jsx'),
  declaration: () => import('./pages/DeclarationPage.jsx'),
  notFound: () => import('./pages/NotFound.jsx'),
};
const AuthShell = lazy(() => pages.auth().then((m) => ({ default: m.AuthShell })));
const LoginForm = lazy(() => pages.auth().then((m) => ({ default: m.LoginForm })));
const RegisterForm = lazy(() => pages.auth().then((m) => ({ default: m.RegisterForm })));
const Confess = lazy(pages.confess);
const Match = lazy(pages.match);
const Profile = lazy(pages.profile);
const Notifications = lazy(pages.notifications);
const Explore = lazy(pages.explore);
const Messages = lazy(pages.messages);
const DeclarationPage = lazy(pages.declaration);
const NotFound = lazy(pages.notFound);

// Con la app ya en pantalla, se precargan las demás en un momento libre: navegar sigue siendo instantáneo.
function usePrefetchPages() {
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(() => Object.values(pages).forEach((load) => load().catch(() => {})));
    return () => cancel(id);
  }, []);
}

// Pestañas de "Recibidas": la bandeja completa y solo las privadas (las que nadie más puede leer).
const INBOX_TABS = [
  { to: '/recibidas', label: 'Todas' },
  { to: '/privadas', label: '🔒 Solo privadas' },
];

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

export default function App() {
  const { loading } = useAuth();
  usePrefetchPages();
  if (loading) return <Boot />;

  return (
    <Suspense fallback={<Boot />}>
    <Routes>
      <Route element={<AuthShell />}>
        <Route path="/login" element={<LoginForm />} />
        <Route path="/register" element={<RegisterForm />} />
      </Route>

      <Route element={<Layout />}>
        <Route
          index
          element={<Feed
              eyebrow="Descubrir"
              title="Declaraciones públicas"
              subtitle="Lo que el ITLA se atreve a decir en voz alta."
              query={{ visibility: 'public' }}
              empty="Aún no hay declaraciones públicas. ¡Sé el primero en confesar!"
            />}
        />
        <Route
          path="privadas"
          element={
            <RequireAuth>
              <Feed
                eyebrow="Mi buzón"
                title="Mis confesiones recibidas"
                subtitle="Todo lo que te han dedicado, en público o en secreto."
                tabs={INBOX_TABS}
                query={{ visibility: 'private' }}
                empty="Nadie te ha enviado una declaración privada todavía. Solo tú puedes leer las que llegan aquí. 🔒"
              />
            </RequireAuth>
          }
        />
        <Route
          path="recibidas"
          element={
            <RequireAuth>
              <Feed
                eyebrow="Mi buzón"
                title="Mis confesiones recibidas"
                subtitle="Todo lo que te han dedicado, en público o en secreto."
                tabs={INBOX_TABS}
                query={{ box: 'received' }}
                empty="Nadie se ha declarado todavía… ¡paciencia! 🌱"
              />
            </RequireAuth>
          }
        />
        <Route
          path="enviadas"
          element={
            <RequireAuth>
              <Feed
                eyebrow="Mi buzón"
                title="Mis confesiones enviadas"
                subtitle="Lo que te atreviste a decir."
                query={{ box: 'sent' }}
                empty="Aún no has enviado ninguna confesión."
              />
            </RequireAuth>
          }
        />
        <Route path="explorar" element={<Explore />} />
        <Route path="mensajes/:id?" element={<RequireAuth><Messages /></RequireAuth>} />
        <Route path="declaracion/:id" element={<DeclarationPage />} />
        <Route path="notificaciones" element={<RequireAuth><Notifications /></RequireAuth>} />
        <Route path="confesar" element={<RequireAuth><Confess /></RequireAuth>} />
        <Route path="match" element={<RequireAuth><Match /></RequireAuth>} />
        <Route path="perfil" element={<RequireAuth><Profile /></RequireAuth>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </Suspense>
  );
}

function Boot() {
  return <div className="boot" role="status" aria-label="Cargando ITLA Crush">💘</div>;
}
