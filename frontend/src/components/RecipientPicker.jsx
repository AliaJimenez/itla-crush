import { useId, useMemo, useRef, useState } from 'react';
import Icon from './Icons.jsx';
import UserMark from './UserMark.jsx';

export const OTHER = 'OTHER';

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Buscador de destinatario con foto: escribe un nombre o @usuario, elige con el mouse o con ↑ ↓ Enter.
// La última opción es "otra persona" (alguien sin cuenta). `value` es el id del usuario, OTHER o ''.
// `onChange(value, typed)` recibe también lo escrito en el buscador.
export default function RecipientPicker({ users, value, onChange, invalid, placeholder = 'Busca por nombre o @usuario…' }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const listId = useId();

  const options = useMemo(() => {
    const q = norm(query.trim().replace(/^@/, ''));
    const list = q ? users.filter((u) => norm(`${u.displayName} ${u.username}`).includes(q)) : users;
    return [...list.slice(0, 8).map((u) => ({ key: String(u.id), user: u })), { key: OTHER, user: null }];
  }, [users, query]);

  const selected = value && value !== OTHER ? users.find((u) => String(u.id) === value) : null;

  function pick(key) {
    onChange(key, query.trim()); // con OTHER, lo escrito sirve como nombre
    setOpen(false);
    setQuery('');
  }

  function onKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (open ? (i + step + options.length) % options.length : 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      pick(options[active].key);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  if (selected || value === OTHER) {
    return (
      <div className="picked">
        {selected ? (
          <>
            <UserMark username={selected.username} avatar={selected.avatarUrl} size={40} />
            <span className="picked-name"><b>{selected.displayName}</b><span className="muted">@{selected.username}</span></span>
          </>
        ) : (
          <>
            <span className="umark picked-other" style={{ width: 40, height: 40 }} aria-hidden="true">✍️</span>
            <span className="picked-name"><b>Otra persona</b><span className="muted">No tiene cuenta en ITLA Crush</span></span>
          </>
        )}
        <button
          type="button"
          className="icon-btn ghost"
          aria-label="Cambiar destinatario"
          title="Cambiar"
          onClick={() => {
            onChange('');
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <Icon name="close" size={18} />
        </button>
      </div>
    );
  }

  return (
    <div className="picker">
      <span className="picker-icon" aria-hidden="true"><Icon name="search" size={18} /></span>
      <input
        ref={input}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        aria-label="Destinatario"
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKey}
      />
      {open && (
        <ul className="picker-list" role="listbox" id={listId}>
          {options.length === 1 && <li className="picker-empty">Nadie con ese nombre.</li>}
          {options.map((o, i) => (
            <li
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`${i === active ? 'active' : ''} ${o.user ? '' : 'other'}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault(); // que el input no pierda el foco antes de elegir
                pick(o.key);
              }}
            >
              {o.user ? (
                <>
                  <UserMark username={o.user.username} avatar={o.user.avatarUrl} size={32} />
                  <span className="picked-name"><b>{o.user.displayName}</b><span className="muted">@{o.user.username}</span></span>
                </>
              ) : (
                <>
                  <span className="umark picked-other" style={{ width: 32, height: 32 }} aria-hidden="true">✍️</span>
                  <span className="picked-name">
                    <b>{query.trim() ? `Otra persona: «${query.trim()}»` : 'Otra persona'}</b>
                    <span className="muted">Alguien que no tiene cuenta</span>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
