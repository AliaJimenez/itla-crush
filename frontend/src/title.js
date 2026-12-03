import { useEffect } from 'react';

// Título de la pestaña: "(3) Explorar · ITLA Crush". El nombre lo pone cada pantalla y el número
// (avisos + chats sin leer) lo pone el proveedor de notificaciones.
let page = '';
let count = 0;

function apply() {
  const base = page ? `${page} · ITLA Crush` : 'ITLA Crush';
  document.title = count > 0 ? `(${count}) ${base}` : base;
}

export function setTitleCount(n) {
  count = n;
  apply();
}

export function usePageTitle(name) {
  useEffect(() => {
    page = name ?? '';
    apply();
  }, [name]);
}
