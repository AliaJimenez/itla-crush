export default function Logo({ size = 'lg' }) {
  return (
    <div className={`logo logo-${size}`} aria-label="ITLA Crush">
      <span className="logo-itla">ITLA</span>
      <span className="logo-crush">Crush<span className="logo-heart">♡</span></span>
    </div>
  );
}

// Ilustración del cupido: WebP reducido (~88 KB) y el PNG original como respaldo; si ninguno
// carga se muestra un emoji.
export function Cupid() {
  return (
    <div className="cupid">
      <picture>
        <source srcSet="/cupid.webp" type="image/webp" />
        <img
          src="/cupid.png"
          alt="Cupido apuntando con su arco"
          width="640"
          height="679"
          decoding="async"
          onError={(e) => {
            e.currentTarget.closest('picture').replaceWith(Object.assign(document.createElement('div'), {
              className: 'cupid-fallback',
              textContent: '👼🏹',
            }));
          }}
        />
      </picture>
    </div>
  );
}
