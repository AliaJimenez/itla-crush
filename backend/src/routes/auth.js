import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { HttpError, parse, wrap } from '../errors.js';
import { signToken } from '../middleware/auth.js';

const name = (label) =>
  z.string({ required_error: `${label} es requerido` })
    .trim()
    .min(1, `${label} es requerido`)
    .max(60, `${label} es demasiado largo`);

const registerSchema = z.object({
  username: z
    .string({ required_error: 'El usuario es requerido' })
    .trim()
    .min(3, 'El usuario debe tener al menos 3 caracteres')
    .max(30, 'El usuario debe tener máximo 30 caracteres')
    .regex(/^[A-Za-z0-9._-]+$/, 'El usuario solo puede tener letras, números, punto, guion y guion bajo'),
  password: z
    .string({ required_error: 'La clave es requerida' })
    .min(6, 'La clave debe tener al menos 6 caracteres')
    .max(72, 'La clave debe tener máximo 72 caracteres'), // límite de bcrypt
  firstName: name('El nombre'),
  lastName: name('El apellido'),
});

const loginSchema = z.object({
  username: z.string({ required_error: 'El usuario es requerido' }).trim().min(1, 'El usuario es requerido'),
  password: z.string({ required_error: 'La clave es requerida' }).min(1, 'La clave es requerida'),
});

export const publicUser = (u) => ({
  id: u.id,
  username: u.username,
  firstName: u.first_name,
  lastName: u.last_name,
  ...('avatar' in u && { avatar: u.avatar ?? null }),
});

// Hash de relleno para que login tarde igual exista o no el usuario.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10);

export function authRouter(db, { requireAuth, limiter = true }) {
  const router = Router();
  const insert = db.prepare(
    'INSERT INTO users (username, password_hash, first_name, last_name) VALUES (?, ?, ?, ?)',
  );
  const byUsername = db.prepare('SELECT * FROM users WHERE username = ?');

  if (limiter) {
    router.use(
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 50,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Demasiados intentos, intenta más tarde' },
      }),
    );
  }

  const usernameTaken = () => new HttpError(409, 'Datos inválidos', { username: 'Ese usuario ya existe' });

  router.post('/register', wrap(async (req, res) => {
    const data = parse(registerSchema, req.body);
    if (byUsername.get(data.username)) throw usernameTaken();

    const hash = await bcrypt.hash(data.password, 10);
    let id;
    try {
      id = insert.run(data.username, hash, data.firstName, data.lastName).lastInsertRowid;
    } catch (e) {
      // Carrera entre dos registros simultáneos con el mismo usuario.
      if (String(e.message).includes('UNIQUE')) throw usernameTaken();
      throw e;
    }
    res.status(201).json({ token: signToken({ id }), user: publicUser(byUsername.get(data.username)) });
  }));

  router.post('/login', wrap(async (req, res) => {
    const data = parse(loginSchema, req.body);
    const user = byUsername.get(data.username);
    const ok = await bcrypt.compare(data.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'Usuario o clave incorrectos');
    res.json({ token: signToken(user), user: publicUser(user) });
  }));

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  return router;
}
