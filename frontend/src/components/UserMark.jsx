import Icon from './Icons.jsx';

// Pares fondo/texto suaves; cada usuario recibe siempre el mismo según su nombre de usuario.
const PALETTE = [
  ['#f6d9dd', '#7a0f1f'],
  ['#fde2c4', '#7a3d00'],
  ['#d6f2df', '#1f5a33'],
  ['#e6ddf7', '#4a2a85'],
  ['#fbeaa8', '#6b5200'],
  ['#d9ecf7', '#1d4a66'],
];

function hash(s) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

// Avatar pequeño para tarjetas y comentarios: foto si la hay, inicial con color propio si no, y máscara
// para los anónimos. Es decorativo: el nombre siempre va escrito al lado.
export default function UserMark({ username, avatar, anonymous = false, size = 40 }) {
  const box = { width: size, height: size };
  if (anonymous || !username) {
    return (
      <span className="umark secret" style={box} aria-hidden="true">
        <Icon name="mask" size={Math.round(size * 0.5)} />
      </span>
    );
  }
  const [bg, fg] = PALETTE[hash(username) % PALETTE.length];
  return (
    <span className="umark" style={{ ...box, fontSize: size * 0.42, background: bg, color: fg }} aria-hidden="true">
      {avatar ? <img src={avatar} alt="" /> : username[0].toUpperCase()}
    </span>
  );
}
