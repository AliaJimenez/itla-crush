// Encabezado editorial de cada pantalla: sección (eyebrow), título, bajada y un separador con corazón.
// `compact` omite la bajada y el separador (pantallas que necesitan toda la altura, como Mensajes).
import { usePageTitle } from '../title.js';

// El título también da nombre a la pestaña del navegador.
export default function PageHeader({ eyebrow, title, subtitle, compact = false, children }) {
  usePageTitle(title);
  return (
    <header className={`page-head ${compact ? 'compact' : ''}`}>
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h1 tabIndex={-1}>{title}</h1>
      {!compact && subtitle && <p className="page-sub">{subtitle}</p>}
      {!compact && (
        <div className="ornament" aria-hidden="true">
          <span>♥</span>
        </div>
      )}
      {children}
    </header>
  );
}
