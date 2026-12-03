import { useEffect, useRef, useState } from 'react';
import Icon from './Icons.jsx';

// Botón "⋯" con un menú desplegable. `children(close)` dibuja las opciones; se cierra al elegir,
// al tocar fuera o con Escape (y el foco vuelve al botón).
export default function MoreMenu({ label = 'Más opciones', children }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const btn = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrap.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    // Lleva el foco a la primera opción para poder seguir con el teclado.
    wrap.current?.querySelector('.more-pop [role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function onMenuKey(e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...wrap.current.querySelectorAll('.more-pop [role="menuitem"]')];
    const i = items.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div className="more" ref={wrap}>
      <button
        ref={btn}
        type="button"
        className="icon-btn ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="more" size={22} />
      </button>
      {open && (
        <div className="more-pop" role="menu" onKeyDown={onMenuKey}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
