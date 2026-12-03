import { Link } from 'react-router-dom';
import { usePageTitle } from '../title.js';

export default function NotFound() {
  usePageTitle('Página no encontrada');
  return (
    <div className="oops">
      <span className="oops-code" aria-hidden="true">4<span>💌</span>4</span>
      <h1 tabIndex={-1}>Esta carta no llegó a su destino</h1>
      <p>La página que buscas no existe o cambió de dirección.</p>
      <div className="oops-actions">
        <Link to="/" className="btn btn-wine">Ir al muro</Link>
        <Link to="/explorar" className="btn btn-plain">Explorar</Link>
      </div>
    </div>
  );
}
