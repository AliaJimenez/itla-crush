// Lluvia de emojis a pantalla completa (celebraciones).
export default function Rain({ emojis, count = 20 }) {
  return (
    <div className="hearts" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37 + 7) % 96}%`,
            animationDelay: `${(i % 6) * 0.18}s`,
            fontSize: 28 + (i % 4) * 8,
          }}
        >
          {emojis[i % emojis.length]}
        </span>
      ))}
    </div>
  );
}
