import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { api, isAbort } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useTick } from '../util.js';
import DeclarationCard, { GuestHint, SkeletonCards } from './DeclarationCard.jsx';
import PrivateLetter from './PrivateLetter.jsx';
import Icon from './Icons.jsx';
import PageHeader from './PageHeader.jsx';

const PAGE = 20;
const POLL_MS = 20000;

const FILTERS = [
  { value: 'all', label: 'Todas', title: 'Todas las intensidades' },
  { value: 'intense', label: '🔥 Intensas', title: 'Solo las más intensas (niveles 4 y 5)' },
  { value: 'soft', label: '🌱 Suaves', title: 'Declaraciones suaves (niveles 1 a 3)' },
];

// Lista de declaraciones: se actualiza sola cada 20 s (contadores en vivo y aviso de nuevas).
// `tabs`: pestañas que comparten la pantalla (p. ej. Recibidas: todas / solo privadas).
export default function Feed({ eyebrow, title, subtitle, tabs, query: baseQuery, empty }) {
  const { user } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const query = useMemo(
    () => ({ ...baseQuery, intensity: filter, sort, ...(q && { q }) }),
    [baseQuery, filter, sort, q],
  );
  const queryKey = JSON.stringify(query);

  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [pending, setPending] = useState(0); // declaraciones nuevas esperando a ser mostradas
  const [fresh, setFresh] = useState(() => new Set());
  const seen = useRef(new Set());
  const loaded = useRef(0);
  // Cada carga completa abre una "generación": las respuestas de generaciones viejas (otro filtro,
  // otra búsqueda) se descartan aunque lleguen tarde, y sus peticiones se cancelan.
  const gen = useRef(0);
  const ctrl = useRef(null);
  useTick();

  // Búsqueda con retardo para no consultar en cada tecla.
  useEffect(() => {
    const id = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(id);
  }, [search]);

  const load = useCallback(
    async ({ silent }) => {
      const my = silent ? gen.current : ++gen.current;
      if (!silent) {
        ctrl.current?.abort();
        ctrl.current = new AbortController();
      }
      try {
        const limit = silent ? Math.min(50, Math.max(PAGE, loaded.current)) : PAGE;
        const r = await api('/declarations', {
          query: { ...JSON.parse(queryKey), limit, offset: 0 },
          signal: ctrl.current?.signal,
        });
        if (my !== gen.current) return;
        const unseen = r.items.filter((d) => !seen.current.has(d.id));

        if (silent) {
          // Refresca contadores de lo que ya se ve y avisa de lo nuevo sin mover la lista.
          setPending(unseen.length);
          setItems((old) => old && old.map((o) => r.items.find((x) => x.id === o.id) ?? o));
          setTotal(r.total);
          return;
        }
        if (seen.current.size > 0 && unseen.length) setFresh(new Set(unseen.map((d) => d.id)));
        r.items.forEach((d) => seen.current.add(d.id));
        loaded.current = r.items.length;
        setItems(r.items);
        setTotal(r.total);
        setPending(0);
        setError('');
      } catch (e) {
        if (isAbort(e) || my !== gen.current) return;
        if (!silent) setError(e.message);
      }
    },
    [queryKey],
  );

  // Carga inicial y al cambiar de bandeja, filtro, orden, búsqueda o sesión.
  useEffect(() => {
    setItems(null);
    setFresh(new Set());
    setPending(0);
    seen.current = new Set();
    loaded.current = 0;
    load({ silent: false });
  }, [load, user?.id]);

  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) load({ silent: true });
    }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => () => ctrl.current?.abort(), []);

  async function more() {
    const my = gen.current;
    setLoadingMore(true);
    try {
      const r = await api('/declarations', {
        query: { ...query, limit: PAGE, offset: items.length },
        signal: ctrl.current?.signal,
      });
      if (my !== gen.current) return;
      r.items.forEach((d) => seen.current.add(d.id));
      setItems((old) => {
        const next = [...old, ...r.items.filter((d) => !old.some((o) => o.id === d.id))];
        loaded.current = next.length;
        return next;
      });
      setTotal(r.total);
    } catch (e) {
      if (!isAbort(e) && my === gen.current) setError(e.message);
    } finally {
      setLoadingMore(false);
    }
  }

  function showNew() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    load({ silent: false });
  }

  const replace = (updated) => setItems((list) => list.map((d) => (d.id === updated.id ? updated : d)));
  const drop = (id) => {
    setItems((list) => list.filter((d) => d.id !== id));
    setTotal((t) => t - 1);
  };
  const filtering = filter !== 'all' || q;

  // Carga automática al acercarse al final de la lista (el botón queda como respaldo).
  const sentinel = useRef(null);
  const moreRef = useRef(more);
  moreRef.current = more;
  const canMore = !!items && items.length < total && !loadingMore && !error;
  useEffect(() => {
    if (!canMore || !sentinel.current || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && moreRef.current(), { rootMargin: '400px' });
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [canMore]);

  function closeSearch() {
    setSearch('');
    setSearchOpen(false);
  }

  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} subtitle={subtitle} />
      {!user && <GuestHint />}

      {tabs && (
        <nav className="tabs" aria-label="Bandejas">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} end>{t.label}</NavLink>
          ))}
        </nav>
      )}

      <div className="toolbar">
        {searchOpen ? (
          <div className="toolbar-search">
            <Icon name="search" size={20} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && closeSearch()}
              placeholder="Buscar por texto o destinatario…"
              aria-label="Buscar declaraciones"
              maxLength={60}
              autoFocus
            />
            <button type="button" className="icon-btn" onClick={closeSearch} aria-label="Cerrar búsqueda">
              <Icon name="close" size={20} />
            </button>
          </div>
        ) : (
          <>
            <div className="seg" role="group" aria-label="Filtrar por intensidad">
              {FILTERS.map((f) => (
                <button key={f.value} className={filter === f.value ? 'on' : ''} onClick={() => setFilter(f.value)} title={f.title} aria-pressed={filter === f.value}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="toolbar-end">
              <button type="button" className="icon-btn" onClick={() => setSearchOpen(true)} aria-label="Buscar" title="Buscar">
                <Icon name="search" size={20} />
              </button>
              <label className={`sort-pill ${sort !== 'recent' ? 'sorted' : ''}`} title="Ordenar">
                <Icon name="sort" size={18} />
                <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar">
                  <option value="recent">Recientes</option>
                  <option value="popular">Populares</option>
                  <option value="intensity">Más intensas</option>
                </select>
              </label>
            </div>
          </>
        )}
      </div>

      {pending > 0 && (
        <button className="new-banner" onClick={showNew}>
          ↑ {pending === 1 ? '1 declaración nueva' : `${pending} declaraciones nuevas`} — ver
        </button>
      )}

      {error && (
        <p className="error-box">
          {error} <button className="link" onClick={() => load({ silent: false })}>Reintentar</button>
        </p>
      )}
      {items === null && !error && <SkeletonCards />}
      {items?.length === 0 && (
        <div className="empty">
          <span className="empty-icon"><Icon name={filtering ? 'search' : 'heartOutline'} size={32} /></span>
          <p>{filtering ? `Sin resultados${q ? ` para «${q}»` : ''}. Prueba otro filtro.` : empty}</p>
          {!filtering && user && <Link to="/confesar" className="btn btn-wine">Hacer una confesión</Link>}
        </div>
      )}
      <div className="feed">
        {items?.map((d) => (
          <div key={d.id} className={fresh.has(d.id) ? 'pop-in' : undefined}>
            {d.isPublic ? (
              <DeclarationCard declaration={d} onChange={replace} onDelete={drop} />
            ) : (
              <PrivateLetter declaration={d} onChange={replace} onDelete={drop} />
            )}
          </div>
        ))}
      </div>
      {items && items.length < total && (
        <div ref={sentinel} className="more-wrap">
          <button className="btn btn-plain more" onClick={more} disabled={loadingMore}>
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      )}
      {items?.length > 0 && items.length >= total && total > 3 && <p className="feed-end">♥ Eso es todo por ahora</p>}
    </>
  );
}
