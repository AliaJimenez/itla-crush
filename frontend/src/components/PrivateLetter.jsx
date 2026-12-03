import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { isOpened, setOpened } from '../letters.js';
import { intensityOf } from '../util.js';
import DeclarationCard from './DeclarationCard.jsx';
import Icon from './Icons.jsx';

const OPEN_MS = 1150; // lo que tarda el sobre en abrirse y sacar la carta

// Una declaración privada llega en un sobre sellado con lacre (del color de su intensidad). Al tocarlo
// se rompe el sello, se abre la solapa y la carta sale; luego se lee como una carta de otra época.
// Las que escribiste tú, y las ya abiertas, se muestran directamente como carta.
export default function PrivateLetter({ declaration: d, onChange, onDelete, startOpen = false }) {
  const { user } = useAuth();
  const lvl = intensityOf(d.intensity);
  const [phase, setPhase] = useState(() => (startOpen || d.isMine || isOpened(user?.id, d.id) ? 'open' : 'closed'));
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  function open() {
    if (phase !== 'closed') return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setPhase('opening');
    timer.current = setTimeout(() => {
      setOpened(user?.id, d.id, true);
      setPhase('open');
    }, reduce ? 0 : OPEN_MS);
  }

  function seal() {
    setOpened(user?.id, d.id, false);
    setPhase('closed');
  }

  if (phase === 'open') {
    return (
      <div className="letter-in">
        <DeclarationCard declaration={d} variant="letter" onChange={onChange} onDelete={onDelete} onSeal={d.isMine || startOpen ? undefined : seal} />
      </div>
    );
  }

  const to = d.recipient.username ?? d.recipient.name;
  const from = d.author?.username ?? 'un admirador secreto';
  return (
    <div className={`envelope-wrap ${phase === 'opening' ? 'opening' : ''}`}>
      <button
        type="button"
        className={`envelope ${phase === 'opening' ? 'open' : ''}`}
        style={{ '--seal': lvl.color }}
        onClick={open}
        aria-label={`Abrir carta privada de ${from} para ${to}`}
      >
        <span className="env-paper">
          <span className="env-letter" />
          <svg className="env-front" viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <polygon points="0,0 50,28 0,48" fill="#e4cd9d" />
            <polygon points="100,0 50,28 100,48" fill="#e0c893" />
            <polygon points="0,48 50,22 100,48" fill="#d6ba86" />
            <polyline points="0,48 50,22 100,48" fill="none" stroke="rgba(100,65,15,.25)" strokeWidth=".35" />
          </svg>
          <svg className="env-flap" viewBox="0 0 100 29" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <polygon points="0,0 100,0 50,29" fill="#d3b47c" />
            <polyline points="0,0 50,29 100,0" fill="none" stroke="rgba(100,65,15,.3)" strokeWidth=".4" />
          </svg>
          <span className="env-seal"><Icon name="heart" size={28} /></span>
          <span className="env-address">
            <span className="env-to">Para {to}</span>
            <span className="env-from">de {from}</span>
          </span>
        </span>
      </button>
      <p className="env-hint">Carta privada · toca el sobre para abrirla</p>
    </div>
  );
}
