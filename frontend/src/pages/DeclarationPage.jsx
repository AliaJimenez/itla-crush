import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import DeclarationCard, { SkeletonCards } from '../components/DeclarationCard.jsx';
import PrivateLetter from '../components/PrivateLetter.jsx';
import PageHeader from '../components/PageHeader.jsx';

// Una declaración con sus comentarios abiertos (destino de enlaces y notificaciones).
export default function DeclarationPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setD(null);
    setMissing(false);
    api(`/declarations/${id}`)
      .then(setD)
      .catch(() => setMissing(true));
  }, [id, user?.id]);

  return (
    <>
      <PageHeader eyebrow="Declaración" title="Una confesión del ITLA" compact>
        <Link to="/" className="back-link">← Volver al muro</Link>
      </PageHeader>
      {missing && (
        <p className="empty">
          No encontramos esta declaración. Puede que se haya eliminado o que sea privada
          {!user && <> (<Link to="/login">inicia sesión</Link> por si es para ti)</>}. 🔒
        </p>
      )}
      {!d && !missing && <SkeletonCards count={1} />}
      {d && (d.isPublic ? (
        <DeclarationCard declaration={d} onChange={setD} onDelete={() => setMissing(true)} defaultOpen />
      ) : (
        <PrivateLetter declaration={d} onChange={setD} onDelete={() => setMissing(true)} startOpen />
      ))}
    </>
  );
}
