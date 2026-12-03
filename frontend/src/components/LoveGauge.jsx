import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { INTENSITY, intensityOf } from '../util.js';
import CountUp from './CountUp.jsx';

// Geometría del medidor: semicírculo de 5 tramos (uno por nivel), de izquierda (1) a derecha (5).
const CX = 120;
const CY = 118;
const R = 96;
const GAP = 1.6; // grados de separación entre tramos

const point = (deg, r = R) => {
  const a = (deg * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
};

function arc(from, to) {
  const [x0, y0] = point(from);
  const [x1, y1] = point(to);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// Termómetro del amor: aguja sobre la escala 1-5 y, al lado, cuántas declaraciones hay de cada nivel.
// Sin `stats` las pide al servidor.
export default function LoveGauge({ stats: given, title = 'Termómetro del amor' }) {
  const [fetched, setFetched] = useState(null);
  useEffect(() => {
    if (given) return;
    api('/stats').then(setFetched).catch(() => setFetched(false));
  }, [given]);
  const data = given ?? fetched;
  if (data === false) return null;

  const avg = data?.averageIntensity ?? null;
  const nearest = avg == null ? null : intensityOf(Math.round(avg));
  const max = Math.max(1, ...(data?.distribution ?? []).map((d) => d.count));
  // La aguja apunta a la izquierda (0°) y gira hasta 180° en el nivel 5.
  const needle = avg == null ? 0 : ((avg - 1) / 4) * 180;

  return (
    <section className="gauge-card" aria-busy={!data}>
      <div className="gauge-side">
        <h2 className="gauge-title">{title}</h2>
        <svg className="gauge" viewBox="0 0 240 132" role="img"
          aria-label={avg == null ? 'Sin datos todavía' : `Intensidad promedio ${avg.toFixed(1)} de 5: ${nearest.name}`}>
          {INTENSITY.map((l, i) => (
            <path
              key={l.level}
              d={arc(180 - i * 36 - GAP, 180 - (i + 1) * 36 + GAP)}
              stroke={l.color}
              className={nearest?.level === l.level ? 'gauge-seg on' : 'gauge-seg'}
            />
          ))}
          {INTENSITY.map((l, i) => {
            const [x, y] = point(180 - i * 36 - 18, R - 30);
            return <text key={l.level} x={x} y={y} className="gauge-emoji">{l.emoji}</text>;
          })}
          {avg != null && (
            <g className="gauge-needle" style={{ '--deg': `${needle}deg` }}>
              <line x1={CX} y1={CY} x2={CX - R + 30} y2={CY} />
            </g>
          )}
          <circle cx={CX} cy={CY} r="7" className="gauge-hub" />
        </svg>
        <div className="gauge-read">
          {avg == null ? (
            <span className="muted">{data ? 'Aún no hay declaraciones.' : 'Cargando…'}</span>
          ) : (
            <>
              <b className="gauge-num">{avg.toFixed(1)}<small>/5</small></b>
              <span className="badge" style={{ '--badge': nearest.color }}>{nearest.emoji} {nearest.name}</span>
            </>
          )}
        </div>
      </div>

      <div className="gauge-dist">
        <p className="gauge-caption">
          {data ? <><b><CountUp value={data.total} /></b> {data.total === 1 ? 'declaración' : 'declaraciones'} por nivel</> : ' '}
        </p>
        <ul className="dist">
          {INTENSITY.map((l, i) => {
            const n = data?.distribution[i].count ?? 0;
            return (
              <li key={l.level} title={l.desc}>
                <span className="dist-label"><span aria-hidden="true">{l.emoji}</span> {l.name}</span>
                <span className="dist-track">
                  <span className="dist-fill" style={{ width: `${(n / max) * 100}%`, background: l.color, animationDelay: `${i * 0.06}s` }} />
                </span>
                <span className="dist-n">{n}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
