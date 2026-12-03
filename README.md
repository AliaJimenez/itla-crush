# 💘 ITLA Crush

Red social de declaraciones de amor para la comunidad del ITLA: confiesa lo que sientes **en público, en una carta privada o en secreto**, reacciona y comenta las declaraciones de los demás y descubre si alguien te eligió en el **Match Ciego**.

Proyecto final de **Programación Web** — Instituto Tecnológico de Las Américas (ITLA), cuatrimestre 2026-C3.

<p align="center">
  <img src="docs/capturas/muro.jpg" alt="Muro de declaraciones públicas" width="100%">
</p>

| Explorar | Iniciar sesión |
|---|---|
| ![Explorar: termómetro del amor y podios](docs/capturas/explorar.jpg) | ![Pantalla de inicio de sesión](docs/capturas/login.jpg) |

---

## Contenido

- [Funciones](#funciones)
- [Tecnologías](#tecnologías)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Cómo ejecutarlo](#cómo-ejecutarlo)
- [Datos de demostración](#datos-de-demostración)
- [Escala de intensidad](#escala-de-intensidad)
- [API](#api)
- [Privacidad y seguridad](#privacidad-y-seguridad)
- [Diseño, accesibilidad y rendimiento](#diseño-accesibilidad-y-rendimiento)
- [Créditos](#créditos)

## Funciones

**Declaraciones**
- Públicas (las ve todo el mundo, incluso sin cuenta) o **cartas privadas** (solo las lee su destinatario).
- Firmadas con tu usuario o **anónimas**: el autor de una anónima nunca se expone en la API.
- Formulario en 4 pasos: destinatario con buscador y foto (o alguien sin cuenta), mensaje con botón **✨ Inspírame**, intensidad del 1 al 5 y forma de envío, con **vista previa en vivo**.
- Las cartas privadas llegan en un **sobre sellado con lacre** del color de su intensidad; al abrirlo sale la carta escrita a mano.

**Interacción**
- Un botón **Reaccionar** con 5 reacciones (❤️ 😍 🥺 😂 🔥): un clic pone ❤️, y al mantenerlo (o con ↑) se elige otra.
- Comentarios con avatar, menú ⋯ (copiar enlace, responder en privado, eliminar con confirmación) y página propia para cada declaración.
- Muro en vivo con filtros (Todas / 🔥 Intensas / 🌱 Suaves), búsqueda, orden por recientes, populares o intensidad, y carga infinita.

**Conectar**
- **Match Ciego**: eliges en secreto hasta 3 personas; solo si la elección es mutua, ambos ven el match.
- **Mensajes** con quien hiciste match, a quien te declaraste o quien te dedicó algo. Si te escribieron en anónimo, hablas con un *Admirador secreto* hasta que decida revelarse.
- **Notificaciones** (declaraciones, reacciones, comentarios y matches) agrupadas por día, con contador en el menú y en el título de la pestaña.

**Descubrir**
- **Explorar**: cifras globales, *termómetro del amor* (intensidad promedio con medidor), podios de los más admirados y de los cupidos del ITLA, y lo más popular.
- **Perfil** con portada, foto (se recorta y reduce en el navegador) y tu actividad.

## Tecnologías

| Parte | Herramientas |
|---|---|
| Frontend | React 19, React Router 7, Vite 8, CSS propio con variables de diseño (sin frameworks de UI) |
| Backend | Node.js 22, Express 5, SQLite embebido (`node:sqlite`), JWT, bcrypt, Zod, Helmet, express-rate-limit |
| Pruebas | `node:test` (25 pruebas de la API) |

## Estructura del proyecto

```
├── backend/
│   ├── src/
│   │   ├── routes/        # auth, users, declarations, matches, chats, notifications, stats
│   │   ├── middleware/    # autenticación con JWT
│   │   ├── db.js          # esquema SQLite y migraciones
│   │   └── app.js         # Express (y sirve frontend/dist en producción)
│   ├── scripts/           # datos de demostración
│   └── test/
├── frontend/
│   ├── public/            # ilustración del cupido (WebP + PNG)
│   └── src/
│       ├── pages/         # una pantalla por archivo (se cargan bajo demanda)
│       ├── components/    # tarjetas, menús, medidor, buscador, etc.
│       └── styles.css     # sistema de diseño completo
└── docs/capturas/
```

## Cómo ejecutarlo

**Requisitos:** Node.js **22.13 o superior** (usa el módulo `node:sqlite`).

### Desarrollo

```bash
# 1. Backend (http://localhost:3000)
cd backend
npm install
cp .env.example .env        # cambia JWT_SECRET por un valor largo y aleatorio
npm run seed                # opcional: datos de demostración
npm run dev

# 2. Frontend (http://localhost:5173) — en otra terminal
cd frontend
npm install
npm run dev                 # Vite reenvía /api al backend
```

### Producción (una sola URL)

```bash
cd frontend && npm run build
cd ../backend && npm start  # sirve la API y el frontend compilado en :3000
```

### Pruebas

```bash
cd backend && npm test
```

### Variables de entorno (`backend/.env`)

| Variable | Descripción | Por defecto |
|---|---|---|
| `PORT` | Puerto del servidor | `3000` |
| `JWT_SECRET` | Secreto para firmar las sesiones | — (obligatorio cambiarlo) |
| `JWT_EXPIRES_IN` | Duración de la sesión | `7d` |
| `DB_PATH` | Archivo de la base de datos | `./data/itlacrush.db` |
| `CORS_ORIGIN` | Orígenes permitidos, separados por coma | `http://localhost:5173` |

## Datos de demostración

`npm run seed` (en `backend/`) crea 8 usuarios — `sofia`, `carlos`, `valeria`, `miguel`, `camila`, `andres`, `lucia` y `diego` —, todos con la clave **`itla1234`**, además de declaraciones de las 5 intensidades, reacciones, comentarios y 2 matches (sofia ↔ carlos, lucia ↔ diego).

- `npm run seed -- --reset` borra todo antes de crear los datos.
- `npm run seed:chats` añade conversaciones de ejemplo, incluido un admirador secreto.

> Son cuentas de prueba: no uses esa clave fuera del entorno local.

## Escala de intensidad

Cada declaración lleva una intensidad que define su color, su sello y cómo se filtra.

| Nivel | Nombre | Significado |
|:-:|---|---|
| 🌱 1 | Mariposas Leves | Atracción casual, cruzamos miradas en el pasillo o la biblioteca. |
| 💛 2 | Crush Declarado | Interés claro, ganas de hablarte en la cafetería. |
| ❤️ 3 | Flechazo Fuerte | Me gustas mucho, me tienes pensando en ti todo el día. |
| 🔥 4 | Amor Intenso | Declaración seria y profunda, sin rodeos. |
| 🚀 5 | Pérdida de Criterio | Te vi en el laboratorio y desde entonces no me concentro en nada. |

## API

API REST en `/api` con autenticación `Authorization: Bearer <token>`. Resumen:

| Recurso | Rutas principales |
|---|---|
| Autenticación | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Usuarios | `GET /users`, `PATCH /users/me`, `GET /users/:username/avatar` |
| Declaraciones | `GET/POST /declarations`, `GET/DELETE /declarations/:id`, `PUT/DELETE /declarations/:id/reaction`, `GET/POST/DELETE /declarations/:id/comments` |
| Match ciego | `GET /matches`, `POST /matches/picks`, `DELETE /matches/picks/:userId` |
| Mensajes | `/chats` (conversaciones, mensajes, revelarse) |
| Notificaciones | `GET /notifications`, `GET /notifications/summary`, `POST /notifications/read-all` |
| Estadísticas | `GET /stats`, `GET /stats/ranking`, `GET /stats/me` |

La referencia completa, con cuerpos y respuestas, está en [`backend/README.md`](backend/README.md).

## Privacidad y seguridad

- El autor de una declaración anónima **nunca** sale en la API: ni en la declaración, ni en notificaciones, ni en rankings, ni en la búsqueda.
- Una declaración privada solo la pueden leer su destinatario y su autor; para cualquier otro responde 404, sin revelar que existe.
- En el Match Ciego solo se ve el número de personas que te eligieron, nunca quiénes, hasta que haya match.
- Claves con bcrypt, sesiones con JWT, validación de entradas con Zod, cabeceras de seguridad con Helmet y límite de intentos en el inicio de sesión.

## Diseño, accesibilidad y rendimiento

- Identidad visual en vino, rosa, crema y dorado, con tipografías Gentium Book Plus (lectura), Josefin Sans (interfaz), Great Vibes (logo) y Dancing Script (cartas).
- Diseño adaptable: barra lateral en escritorio, columna derecha en pantallas anchas y barra de pestañas inferior en el celular.
- Accesibilidad: navegación completa con teclado, enlace *Saltar al contenido*, foco y anuncio del título al cambiar de pantalla, etiquetas para lectores de pantalla y respeto de *reducir movimiento*.
- Rendimiento: cada pantalla se descarga al abrirla y se precarga en segundo plano; las fotos de perfil se sirven como imágenes cacheables; ilustración en WebP.
- Página 404 propia y pantalla de error que no deja la aplicación en blanco.

## Créditos

- Desarrollado por **Aliandy Jiménez** ([@AliaJimenez](https://github.com/AliaJimenez)).
- Ilustración de cupido: grabado de dominio público (CC0, rawpixel), recoloreado en tinta vino.
