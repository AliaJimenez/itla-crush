export default function Avatar({ user, size = 128 }) {
  const initials = user ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() : '';
  return (
    <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {user?.avatar ? <img src={user.avatar} alt="" /> : <span>{initials}</span>}
    </div>
  );
}
