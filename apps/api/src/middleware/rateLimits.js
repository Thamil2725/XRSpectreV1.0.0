import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { verifyToken } from '../lib/auth.js';

const MINUTE = 60 * 1000;

function limiter({ windowMs, limit, message, keyGenerator, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    message: { error: message },
    ...(keyGenerator ? { keyGenerator } : {}),
  });
}

// Rate-limit authenticated traffic per user rather than per IP: during an
// exam a whole lab usually sits behind one NAT address, and an IP-keyed
// limit would throttle every student in the room together.
function userOrIpKey(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const payload = verifyToken(header.slice('Bearer '.length));
      if (payload?.userId) return `user:${payload.userId}`;
    } catch { /* fall back to IP */ }
  }
  return `ip:${ipKeyGenerator(req.ip)}`;
}

export const apiLimiter = limiter({
  windowMs: MINUTE,
  limit: 300,
  keyGenerator: userOrIpKey,
  message: 'Too many requests, please try again later.',
});

// Brute-force protection per (IP, account), plus a looser per-IP cap that
// still lets a full lab of students log in at the same time. The account
// limiter counts failed attempts only, so signing in again (a new device,
// an expired session) never locks a user out.
export const loginLimiters = [
  limiter({
    windowMs: MINUTE,
    limit: 120,
    message: 'Too many login attempts. Try again later.',
  }),
  limiter({
    windowMs: 15 * MINUTE,
    limit: 10,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.email ?? '').trim().toLowerCase()}`,
    skipSuccessfulRequests: true,
    message: 'Too many login attempts for this account. Try again later.',
  }),
];

export const signupLimiter = limiter({
  windowMs: 60 * MINUTE,
  limit: 150,
  message: 'Too many signup attempts. Try again later.',
});

// Code execution is the expensive part of the platform; limit it per
// student (not per IP — a whole exam hall often shares one address).
// Must run after requireAuth.
export const executionLimiter = limiter({
  windowMs: MINUTE,
  limit: 30,
  keyGenerator: (req) => `student:${req.user.userId}`,
  message: 'Too many execution requests. Please slow down.',
});
