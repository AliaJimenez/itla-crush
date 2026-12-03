import { Component } from 'react';

// Si una pantalla falla al dibujarse, muestra un aviso amable en vez de dejar la página en blanco.
// Se reinicia al cambiar de pantalla (el padre le cambia la `key`). Un fallo al cargar el código de
// una pantalla (p. ej. tras publicar una versión nueva) se arregla recargando.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Error en la pantalla:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunk = /dynamically imported module|Failed to fetch|Loading chunk/i.test(String(this.state.error?.message));
    return (
      <div className="oops" role="alert">
        <span className="oops-icon" aria-hidden="true">💔</span>
        <h1>{chunk ? 'Hay una versión nueva' : 'Algo se rompió'}</h1>
        <p>
          {chunk
            ? 'No pudimos cargar esta pantalla. Recarga para usar la versión más reciente.'
            : 'Esta pantalla tuvo un problema inesperado. Tus datos están a salvo: prueba a recargar.'}
        </p>
        <div className="oops-actions">
          <button type="button" className="btn btn-wine" onClick={() => window.location.reload()}>Recargar</button>
          <a href="/" className="btn btn-plain">Ir al muro</a>
        </div>
      </div>
    );
  }
}
