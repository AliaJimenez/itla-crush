import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import CountUp from '../components/CountUp.jsx';
import LoveGauge from '../components/LoveGauge.jsx';
import PageHeader from '../components/PageHeader.jsx';
import UserMark from '../components/UserMark.jsx';
import { intensityOf } from '../util.js';

const plural = (n) => (n === 1 ? 'declaración' : 'declaraciones');
const MEDALS = ['🥇', '🥈', '🥉'];

// Podio: los 3 primeros en escalones (2º, 1º, 3º) y el resto en lista.
function Podium({ title, subtitle, rows }) {
  const top = rows.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return (
    <section className="podium-card">
      <h2>{title}</h2>
      <p className="muted podium-sub">{subtitle}</p>
      {rows.length === 0 ? (
        <p className="muted">Aún no hay datos.</p>
      ) : (
        <>
          <ol className="podium-steps">
            {order.map((r) => {
              const place = top.indexOf(r) + 1;
              return (
                <li key={r.username} className={`step step-${place}`}>
                  <span className="step-who">
                    <span className="step-mark">
                      <UserMark username={r.username} avatar={r.avatarUrl} size={place === 1 ? 72 : 58} />
                      <span className="step-medal" aria-hidden="true">{MEDALS[place - 1]}</span>
                    </span>
                    <b title={r.displayName}>{r.displayName}</b>
                    <span className="muted">@{r.username}</span>
                  </span>
                  <span className="step-block">
                    <span className="sr-only">Puesto {place}: </span>
                    <b>{r.count}</b>
                    <small>{plural(r.count)}</small>
                  </span>
                </li>
              );
            })}
          </ol>
          {rows.length > 3 && (
            <ol className="podium-rest" start={4}>
              {rows.slice(3).map((r, i) => (
                <li key={r.username}>
                  <span className="rank">{i + 4}</span>
                  <UserMark username={r.username} avatar={r.avatarUrl} size={32} />
                  <span className="who"><b>{r.displayName}</b> <span className="muted">@{r.username}</span></span>
                  <span className="score">{r.count}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

export default function Explore() {
  const [stats, setStats] = useState(null);
  const [ranking, setRanking] = useState(null);
  const [hot, setHot] = useState(null);

  useEffect(() => {
    api('/stats').then(setStats).catch(() => setStats(false));
    api('/stats/ranking').then(setRanking).catch(() => setRanking(false));
    api('/declarations', { query: { visibility: 'public', sort: 'popular', limit: 5 } })
      .then((r) => setHot(r.items))
      .catch(() => setHot([]));
  }, []);

  return (
    <>
      <PageHeader
        eyebrow="Descubrir"
        title="Explorar"
        subtitle="El pulso del amor en el ITLA: lo que se dice, a quién y con cuánta intensidad."
      />

      {stats && (
        <dl className="stat-strip">
          {[
            [stats.users, 'usuarios', '👥'],
            [stats.total, 'declaraciones', '💌'],
            [stats.reactions, 'reacciones', '❤️'],
            [stats.comments, 'comentarios', '💬'],
            [stats.matches, 'matches', '💘'],
          ].map(([n, label, icon]) => (
            <div key={label}>
              <dt><span aria-hidden="true">{icon}</span> {label}</dt>
              <dd><CountUp value={n} /></dd>
            </div>
          ))}
        </dl>
      )}

      {stats !== false && <LoveGauge stats={stats || undefined} />}

      {ranking && (
        <div className="podiums">
          <Podium title="Los más admirados" subtitle="Quienes más declaraciones públicas han recibido" rows={ranking.mostAdmired} />
          <Podium title="Cupidos del ITLA" subtitle="Quienes más se declaran en público (sin contar anónimas)" rows={ranking.topCupids} />
        </div>
      )}

      <h2 className="section-title">Lo más popular ahora</h2>
      {hot?.length === 0 && <p className="muted">Todavía no hay declaraciones públicas.</p>}
      <ol className="popular">
        {hot?.map((d, i) => {
          const lvl = intensityOf(d.intensity);
          return (
            <li key={d.id} style={{ animationDelay: `${i * 0.07}s`, '--lvl': lvl.color }}>
              <Link to={`/declaracion/${d.id}`}>
                <span className="popular-rank" aria-hidden="true">{i + 1}</span>
                <span className="popular-main">
                  <span className="popular-who">
                    <UserMark username={d.author?.username} anonymous={!d.author} avatar={d.author?.avatarUrl} size={26} />
                    {d.author ? `@${d.author.username}` : 'Anónimo'} <span className="muted">para</span>{' '}
                    {d.recipient.username ? `@${d.recipient.username}` : d.recipient.name}
                  </span>
                  <span className="popular-body">«{d.body.length > 140 ? `${d.body.slice(0, 140)}…` : d.body}»</span>
                  <span className="popular-meta">
                    <span className="pill" style={{ '--badge': lvl.color }}>{lvl.emoji} {lvl.name}</span>
                    <span>❤️ {d.reactionTotal}</span>
                    <span>💬 {d.commentCount}</span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </>
  );
}
