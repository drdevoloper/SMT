import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { loginSchema, createUserSchema } from '../utils/validators.js';
import { signToken, cookieOptions, COOKIE_NAME } from '../utils/token.js';
import { audit } from '../utils/audit.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again later.' },
});

router.post('/login', loginLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username: username.toLowerCase(), isActive: true }).select('+passwordHash');
    if (!user || !(await user.verifyPassword(password)))
      return res.status(401).json({ error: 'Invalid credentials' });

    user.lastLoginAt = new Date();
    await user.save();

    const token = signToken(user);
    res.cookie(COOKIE_NAME, token, cookieOptions());
    req.user = { id: user._id, username: user.username, role: user.role };
    await audit(req, 'LOGIN', 'User', user._id);
    res.json({ user: user.toJSON() });
  } catch (e) {
    next(e);
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    res.json({ user: user.toJSON() });
  } catch (e) {
    next(e);
  }
});

// Admin-only: create a staff/admin user.
router.post('/users', requireAuth, requireRole('admin'), validate(createUserSchema), async (req, res, next) => {
  try {
    const { name, username, password, role } = req.body;
    const exists = await User.findOne({ username: username.toLowerCase() });
    if (exists) return res.status(409).json({ error: 'Username already taken' });
    const user = new User({ name, username, role });
    await user.setPassword(password);
    await user.save();
    await audit(req, 'CREATE_USER', 'User', user._id, { role });
    res.status(201).json({ user: user.toJSON() });
  } catch (e) {
    next(e);
  }
});

// Change own password.
router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!user || !(await user.verifyPassword(String(currentPassword || '')))) return res.status(401).json({ error: 'Current password is incorrect' });
    await user.setPassword(String(newPassword));
    await user.save();
    await audit(req, 'CHANGE_PASSWORD', 'User', user._id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/users', requireAuth, requireRole('admin'), async (_req, res, next) => {
  try {
    res.json({ users: await User.find().sort({ createdAt: -1 }) });
  } catch (e) {
    next(e);
  }
});

export default router;
