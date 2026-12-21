import { verifyToken } from '../lib/auth.js';
import { prisma } from '../config/prisma.js';

const PRESENCE_WRITE_INTERVAL_MS = 60 * 1000;

// Verifies the bearer token AND re-loads the account from the database,
// so a deleted (or demoted) user loses access immediately instead of
// keeping it until their 12h token expires. Role-specific profile IDs
// come from the database, never from the token.

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header.' });
  }

  let payload;
  try {
    payload = verifyToken(header.slice('Bearer '.length));
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        role: true,
        lastSeenAt: true,
        student: { select: { id: true } },
        admin: { select: { id: true } },
        mentor: { select: { id: true } },
      },
    });
    if (!user || user.role !== payload.role) {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }
    req.user = {
      userId: user.id,
      role: user.role,
      studentId: user.student?.id,
      adminId: user.admin?.id,
      mentorId: user.mentor?.id,
    };
    // Track presence (throttled: at most one write per minute per user).
    const now = Date.now();
    const last = user.lastSeenAt ? new Date(user.lastSeenAt).getTime() : 0;
    if (now - last > PRESENCE_WRITE_INTERVAL_MS) {
      prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date(now) } }).catch(() => {});
    }
    next();
  } catch (err) {
    next(err);
  }
}

const PROFILE_ID_BY_ROLE = { ADMIN: 'adminId', STUDENT: 'studentId', MENTOR: 'mentorId' };

function hasProfile(user, role) {
  return Boolean(user[PROFILE_ID_BY_ROLE[role]]);
}

// Allows the request when the authenticated user has one of `roles` AND
// the matching profile row exists. Must run after requireAuth.
export function requireAnyRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: `This action requires the ${roles.join(' or ')} role.` });
    }
    if (!hasProfile(req.user, req.user.role)) {
      return res.status(403).json({ error: `No ${req.user.role.toLowerCase()} profile is linked to this account.` });
    }
    next();
  };
}

export function requireRole(role) {
  return requireAnyRole(role);
}
