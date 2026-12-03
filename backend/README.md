# Backend – ITLA Crush

API REST (Node 22 + Express + SQLite embebido `node:sqlite`). Auth con JWT.

```bash
npm install
cp .env.example .env   # y cambia JWT_SECRET
npm run dev            # http://localhost:3000
npm test
```

## Endpoints

Errores: `{ "error": "mensaje", "details": { "campo": "mensaje" } }` (`details` solo en validaciones 400/409).
Rutas protegidas: header `Authorization: Bearer <token>`.

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| POST | `/api/auth/register` | – | `{ username, password, firstName, lastName }` → `201 { token, user }` |
| POST | `/api/auth/login` | – | `{ username, password }` → `{ token, user }` |
| GET | `/api/auth/me` | sí | Usuario actual |
| GET | `/api/users` | sí | Usuarios para elegir destinatario: `{ items: [{ id, username, firstName, lastName, displayName, avatarUrl }] }` |
| GET | `/api/users/:username/avatar` | – | Foto de perfil como imagen (404 si no tiene). Las respuestas la enlazan en `avatarUrl` |
| GET | `/api/declarations?visibility=all\|public\|private&limit=20&offset=0` | opcional | Sin sesión solo públicas (`private` → 401). `private` = privadas dirigidas a mí. Filtros: `intensity=all\|intense\|soft`, `sort=recent\|popular\|intensity`, `q=texto`. `{ items, total, limit, offset }` |
| GET | `/api/declarations/:id` | opcional | 404 si es privada y no hay sesión |
| POST | `/api/declarations` | sí | Crear declaración (abajo) |
| DELETE | `/api/declarations/:id` | sí | Borrar una declaración propia |
| GET | `/api/declarations?box=received\|sent` | sí | Confesiones dirigidas a mí / enviadas por mí |
| PUT/DELETE | `/api/declarations/:id/reaction` | sí | `{ type: love\|wow\|aww\|laugh\|fire }`; una reacción por usuario. Devuelve la declaración actualizada |
| GET | `/api/declarations/:id/comments` | opcional | Según la visibilidad de la declaración |
| POST | `/api/declarations/:id/comments` | sí | `{ body }` (máx. 500) |
| DELETE | `/api/declarations/:id/comments/:cid` | sí | Solo el autor del comentario |
| PATCH | `/api/users/me` | sí | `{ firstName, lastName, avatar? }`; avatar = data URL PNG/JPEG/WEBP (≤200 KB) o `null` para quitarlo |
| GET | `/api/matches` | sí | Match ciego: `{ maxPicks, picks, matches, admirersCount }` |
| POST | `/api/matches/picks` | sí | `{ userId }`; máx. 3 crushes. Devuelve el estado + `justMatched` |
| DELETE | `/api/matches/picks/:userId` | sí | Quitar un crush |
| GET | `/api/chats` · `/api/chats/summary` | sí | Conversaciones y no leídos |
| POST | `/api/chats` | sí | `{ userId }` o `{ declarationId }`: abre (o reutiliza) una conversación |
| GET/POST | `/api/chats/:id/messages` | sí | Leer / enviar mensajes |
| POST | `/api/chats/:id/reveal` | sí | El admirador secreto revela su identidad |
| GET | `/api/notifications` · `/api/notifications/summary` | sí | Avisos y número sin leer |
| POST | `/api/notifications/read-all` · `/api/notifications/:id/read` | sí | Marcar como leídas |
| GET | `/api/stats` | – | Totales, intensidad promedio y distribución por nivel |
| GET | `/api/stats/ranking` | – | Más admirados y cupidos (solo públicas y no anónimas) |
| GET | `/api/stats/me` | sí | Tu actividad |

### Crear declaración

```json
{
  "recipientUserId": 3,          // usuario escogido del combobox...
  "recipientName": "Nombre",     // ...o texto libre si eligió OTRO (uno de los dos es requerido)
  "body": "Texto de la declaración",   // requerido, máx. 2000
  "isPublic": true,              // default true: false = carta privada (solo su destinatario)
  "isAnonymous": false,          // default false: false = se muestra el username del autor
  "intensity": 3                 // 1 a 5, default 3
}
```

### Declaración (respuesta)

```json
{
  "id": 1, "body": "...",
  "recipient": { "userId": 3, "username": "ana", "name": "Ana Pérez", "avatarUrl": null },   // userId null si fue "OTRO"
  "isPublic": true, "isAnonymous": false, "intensity": 3,
  "author": { "username": "ali", "avatarUrl": "/api/users/ali/avatar?v=1262" },   // null si es anónima
  "isMine": false,
  "reactions": { "love": 2 }, "reactionTotal": 2, "myReaction": null, "commentCount": 3,
  "createdAt": "2026-10-05T15:30:00.000Z"
}
```

Las declaraciones anónimas nunca exponen al autor en la API (ni a otros usuarios con sesión); `isMine` permite al frontend marcar las propias.

### Match ciego
Cada usuario elige en secreto hasta 3 personas. Solo cuando la elección es mutua aparece el match en ambos lados; si no, nunca se revela quién eligió a quién (solo `admirersCount`, el número de personas que te eligieron sin match).

Si existe `../frontend/dist`, este servidor también lo sirve en `/`.
