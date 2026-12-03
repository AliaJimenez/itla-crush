import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from '../errors.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user.id) }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

// Factory: necesita la db para confirmar que el usuario del token aún existe.
export function authMiddleware(db) {
  const findUser = db.prepare('SELECT id, username, first_name, last_name, avatar FROM users WHERE id = ?');

  function load(req, { required }) {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      if (required) throw new HttpError(401, 'Se requiere iniciar sesión');
      return;
    }
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = findUser.get(Number(payload.sub));
      if (!user) throw new Error('usuario inexistente');
      req.user = user;
    } catch {
      // Un token inválido siempre es error, incluso en rutas opcionales:
      // evita mostrar silenciosamente solo contenido público a una sesión vencida.
      throw new HttpError(401, 'Sesión inválida o expirada');
    }
  }

  const middleware = (required) => (req, _res, next) => {
    try {
      load(req, { required });
      next();
    } catch (e) {
      next(e);
    }
  };

  return { requireAuth: middleware(true), optionalAuth: middleware(false) };
}
