import jwt from 'jsonwebtoken';

const COOKIE_NAME = process.env.COOKIE_NAME || 'tms_token';

export function signToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role, name: user.name, username: user.username },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

export function cookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,                       // HTTPS-only in production
    sameSite: isProd ? 'none' : 'lax',    // cross-site (Netlify -> Railway) in prod
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
}

export { COOKIE_NAME };
