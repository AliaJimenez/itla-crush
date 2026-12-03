// Cartas privadas ya abiertas por este usuario en este navegador (las nuevas llegan selladas).
const KEY = 'itla-crush-opened-letters';

function read() {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {
    return new Set();
  }
}

export const isOpened = (userId, declarationId) => read().has(`${userId}:${declarationId}`);

export function setOpened(userId, declarationId, opened) {
  try {
    const set = read();
    const key = `${userId}:${declarationId}`;
    if (opened) set.add(key);
    else set.delete(key);
    localStorage.setItem(KEY, JSON.stringify([...set].slice(-500)));
  } catch {
    /* sin almacenamiento: la carta vuelve a estar sellada al recargar */
  }
}
