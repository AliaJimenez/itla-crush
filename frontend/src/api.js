const TOKEN_KEY = 'itla-crush-token';

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const setToken = (token) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* sin almacenamiento: la sesión dura lo que dure la página */ }
};

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details || {};
  }
}

// Fallos pasajeros (servidor reiniciando, proxy sin respuesta, red caída): las lecturas se reintentan solas.
const TRANSIENT = new Set([0, 502, 503, 504]);
const RETRY_DELAYS = [400, 1200];

const MESSAGES = {
  0: 'No se pudo conectar con el servidor. Revisa tu conexión.',
  5: 'El servidor no respondió. Inténtalo de nuevo en unos segundos.',
};

const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(signal.reason ?? new DOMException('Abortado', 'AbortError'));
    }, { once: true });
  });

// El cuerpo puede venir vacío o no ser JSON (p. ej. la página de error de un proxy).
function parse(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export const isAbort = (e) => e?.name === 'AbortError';

export async function api(path, { method = 'GET', body, query, signal } = {}) {
  const qs = query
    ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString()
    : '';
  const retries = method === 'GET' ? RETRY_DELAYS.length : 0;

  for (let attempt = 0; ; attempt++) {
    const token = getToken();
    let res;
    try {
      res = await fetch(`/api${path}${qs}`, {
        method,
        signal,
        headers: {
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      if (isAbort(e)) throw e;
      res = null;
    }
    const status = res ? res.status : 0;

    if (TRANSIENT.has(status) && attempt < retries) {
      await wait(RETRY_DELAYS[attempt], signal);
      continue;
    }
    if (!res) throw new ApiError(0, MESSAGES[0]);

    const data = parse(await res.text());
    if (res.ok) return data;

    // Sesión vencida: avisa a la app para que cierre sesión.
    if (status === 401 && token && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('auth:expired'));
    }
    const fallback = status >= 500 ? MESSAGES[5] : 'Algo salió mal. Inténtalo de nuevo.';
    throw new ApiError(status, data?.error || fallback, data?.details);
  }
}
