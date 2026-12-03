import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { INTENSITY, intensityOf } from '../util.js';

// Columna derecha de las pantallas de lectura. Los datos cambian poco: se guardan un minuto para no
// volver a pedirlos en cada cambio de pantalla.
const TTL = 60000;
let cache = { at: 0, data: null };

async function loadRail() {
  if (cache.data && Date.now() - cache.at < TTL) return cache.data;
  const [stats, ranking] = await Promise.all([api('/stats'), api('/stats/ranking')]);
  cache = { at: Date.now(), data: { stats, ranking } };
  return cache.data;
}

function Thermometer({ stats }) {
  const avg = stats.averageIntensity;
  if (avg == null) return <p className="muted">Aún no hay declaraciones.</p>;
  const lvl = intensityOf(Math.round(avg));
  const total = Math.max(1, stats.distribution.reduce((s, d) => s + d.count, 0));
  return (
    <>
      <div className="thermo-head">
        <span className="thermo-num" style={{ '--badge': lvl.color }}>{avg.toFixed(1)}<small>/5</small></span>
        <span className="thermo-name">
          <b><span aria-hidden="true">{lvl.emoji}</span> {lvl.name}</b>
          <small>{stats.total} {stats.total === 1 ? 'declaración' : 'declaraciones'}</small>
        </span>
      </div>
      <div className="thermo-bar" role="img" aria-label="Declaraciones por nivel de intensidad">
        {INTENSITY.map((l, i) => {
          const n = stats.distribution[i].count;
          return n ? <span key={l.level} style={{ flexGrow: n / total, background: l.color }} title={`${l.name}: ${n}`} /> : null;
        })}
      </div>
    </>
  );
}

export default function RightRail() {
  const { user } = useAuth();
  const [data, setData] = useState(cache.data);

  useEffect(() => {
    let alive = true;
    loadRail().then((d) => alive && setData(d)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const top = data?.ranking.mostAdmired.slice(0, 3) ?? [];

  return (
    <aside className="rail" aria-label="Resumen del ITLA">
      <section className="rail-card">
        <span className="eyebrow">Termómetro del amor</span>
        {data ? <Thermometer stats={data.stats} /> : <div className="rail-skel" />}
        <Link to="/explorar" className="rail-more">Ver estadísticas →</Link>
      </section>

      {top.length > 0 && (
        <section className="rail-card">
          <span className="eyebrow">Los más admirados</span>
          <ol className="rail-rank">
            {top.map((r, i) => (
              <li key={r.username}>
                <span className={`rank rank-${i + 1}`}>{i + 1}</span>
                <span className="rail-who">
                  <b>{r.displayName}</b>
                  <small>@{r.username}</small>
                </span>
                <span className="rail-count" title={`${r.count} declaraciones públicas recibidas`}>{r.count}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="rail-card rail-match">
        <span className="eyebrow">Match Ciego</span>
        <p>Elige en secreto hasta 3 personas. Si alguna también te elige, ambos reciben el match.</p>
        <Link to={user ? '/match' : '/login'} className="btn btn-wine">{user ? 'Elegir en secreto' : 'Entrar para jugar'}</Link>
      </section>
    </aside>
  );
}
