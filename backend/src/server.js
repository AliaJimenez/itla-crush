import { config } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';

const app = createApp(openDb(config.dbPath));
app.listen(config.port, () => {
  console.log(`API ITLA Crush escuchando en http://localhost:${config.port}`);
});
