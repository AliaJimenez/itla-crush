import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse } from '../errors.js';
import { publicUser } from './auth.js';

const name = (label) =>
  z.string({ required_error: `${label} es requerido` })
    .trim()
    .min(1, `${label} es requerido`)
    .max(60, `${label} es demasiado largo`);

// El avatar es un data URL de imagen (el frontend lo reduce antes de enviarlo).
const profileSchema = z.object({
  firstName: name('El nombre'),
  lastName: name('El apellido'),
  avatar: z
    .string()
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'El avatar debe ser una imagen PNG, JPEG o WEBP')
    .max(200_000, 'El avatar es demasiado grande')
    .nullish(),
});

// URL pública de la foto de un usuario (o null). `v` cambia al cambiar la foto para no ver una vieja en caché.
export const avatarUrl = (username, version) =>
  username && version ? `/api/users/${encodeURIComponent(username)}/avatar?v=${version}` : null;

export function usersRouter(db, { requireAuth }) {
  const router = Router();
  const all = db.prepare(
    'SELECT id, username, first_name, last_name, length(avatar) AS av FROM users ORDER BY first_name COLLATE NOCASE, last_name COLLATE NOCASE',
  );
  const update = db.prepare('UPDATE users SET first_name = ?, last_name = ?, avatar = ? WHERE id = ?');
  const fresh = db.prepare('SELECT id, username, first_name, last_name, avatar FROM users WHERE id = ?');

  // Lista de usuarios registrados para el combobox de destinatario.
  router.get('/', requireAuth, (_req, res) => {
    res.json({
      items: all.all().map((u) => ({
        ...publicUser(u),
        displayName: `${u.first_name} ${u.last_name}`,
        avatarUrl: avatarUrl(u.username, u.av),
      })),
    });
  });

  // Foto de perfil como imagen (para <img>): así las listas no cargan el base64 de cada usuario.
  const avatarOf = db.prepare('SELECT avatar FROM users WHERE username = ?');
  router.get('/:username/avatar', (req, res) => {
    const m = avatarOf.get(req.params.username)?.avatar?.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
    if (!m) throw new HttpError(404, 'Este usuario no tiene foto');
    res.set('Cache-Control', 'public, max-age=86400');
    res.type(m[1]).send(Buffer.from(m[2], 'base64'));
  });

  // Editar perfil. `avatar: null` lo elimina; omitirlo lo deja igual.
  router.patch('/me', requireAuth, (req, res) => {
    const data = parse(profileSchema, req.body);
    const avatar = data.avatar === undefined ? req.user.avatar : data.avatar;
    update.run(data.firstName, data.lastName, avatar, req.user.id);
    res.json({ user: publicUser(fresh.get(req.user.id)) });
  });

  return router;
}
