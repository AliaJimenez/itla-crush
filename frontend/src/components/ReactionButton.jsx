import { useEffect, useRef, useState } from 'react';
import { REACTIONS } from '../util.js';
import Icon from './Icons.jsx';

const OPEN_DELAY = 350; // al pasar el mouse
const CLOSE_DELAY = 250;
const LONG_PRESS = 450; // en pantallas táctiles

// Un solo botón "Reaccionar": un clic pone ❤️ (o quita tu reacción); al dejar el mouse encima, mantener
// pulsado o con la flecha ↑ se abre el selector con las 5 reacciones.
export default function ReactionButton({ mine, onReact }) {
  const [open, setOpen] = useState(false);
  const [burst, setBurst] = useState(null); // { type, key }: burbujas al reaccionar
  const wrap = useRef(null);
  const main = useRef(null);
  const timer = useRef(0);
  const longPressed = useRef(false);
  const current = REACTIONS.find((r) => r.type === mine);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Cerrar al tocar fuera.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrap.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  function choose(type) {
    setOpen(false);
    const removing = type === mine;
    if (!removing) setBurst({ type, key: Date.now() });
    onReact(removing ? null : type);
  }

  function later(fn, ms) {
    clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  }

  function openPicker(focusFirst) {
    setOpen(true);
    if (focusFirst) requestAnimationFrame(() => wrap.current?.querySelector('.react-picker button')?.focus());
  }

  function onPickerKey(e) {
    const items = [...wrap.current.querySelectorAll('.react-picker button')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = e.key === 'ArrowRight' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[next].focus();
    } else if (e.key === 'Escape' || e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(false);
      main.current?.focus();
    }
  }

  return (
    <div
      className="react-wrap"
      ref={wrap}
      onPointerEnter={(e) => e.pointerType === 'mouse' && later(() => setOpen(true), OPEN_DELAY)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && later(() => setOpen(false), CLOSE_DELAY)}
    >
      {open && (
        <div className="react-picker" role="menu" aria-label="Elegir reacción" onKeyDown={onPickerKey}>
          {REACTIONS.map((r, i) => (
            <button
              key={r.type}
              type="button"
              role="menuitemradio"
              aria-checked={mine === r.type}
              aria-label={r.label}
              className={mine === r.type ? 'on' : undefined}
              style={{ '--i': i }}
              onClick={() => choose(r.type)}
            >
              <span aria-hidden="true">{r.emoji}</span>
              <em>{r.label}</em>
            </button>
          ))}
        </div>
      )}
      <button
        ref={main}
        type="button"
        className={`act react-main ${current ? 'on' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-pressed={!!current}
        aria-label={current ? `Tu reacción: ${current.label}. Pulsa para quitarla; flecha arriba para cambiarla` : 'Reaccionar; flecha arriba para elegir'}
        title={current ? 'Quitar tu reacción (↑ para cambiarla)' : 'Reaccionar (↑ para elegir)'}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          choose(mine ?? 'love');
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            openPicker(true);
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return;
          longPressed.current = false;
          later(() => {
            longPressed.current = true;
            openPicker(false);
          }, LONG_PRESS);
        }}
        onPointerUp={(e) => e.pointerType !== 'mouse' && !longPressed.current && clearTimeout(timer.current)}
        onPointerCancel={() => clearTimeout(timer.current)}
        onContextMenu={(e) => longPressed.current && e.preventDefault()}
      >
        {current ? <span className="react-emoji" key={current.type}>{current.emoji}</span> : <Icon name="heartOutline" size={18} />}
        <span>{current ? current.label : 'Reaccionar'}</span>
        {burst && (
          <span className="burst" key={burst.key} aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <i key={i} style={{ '--a': `${i * 51}deg` }}>{REACTIONS.find((r) => r.type === burst.type)?.emoji}</i>
            ))}
          </span>
        )}
      </button>
    </div>
  );
}
