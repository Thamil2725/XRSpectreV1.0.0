import { prisma } from '../config/prisma.js';
import { hashPassword, verifyPassword, signToken } from '../lib/auth.js';
import { studentSignupSchema, loginSchema } from '../lib/validation.js';
import { HttpError, asyncHandler } from '../middleware/errorHandler.js';

const USER_WITH_ADMIN_FLAG = { admin: { select: { isSuperAdmin: true } } };

// The user object the frontend keeps in its auth context.
function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isSuperAdmin: Boolean(user.admin?.isSuperAdmin),
  };
}

function markSeen(userId) {
  prisma.user.update({ where: { id: userId }, data: { lastSeenAt: new Date() } }).catch(() => {});
}

export const getMe = asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user.userId }, include: USER_WITH_ADMIN_FLAG });
  if (!user) throw new HttpError(404, 'User not found.');
  res.json(publicUser(user));
});

// Heartbeat: clients call this periodically to mark the user as online.
export const heartbeat = asyncHandler(async (req, res) => {
  await prisma.user.update({ where: { id: req.user.userId }, data: { lastSeenAt: new Date() } });
  res.status(204).end();
});

export const signupStudent = asyncHandler(async (req, res) => {
  const data = studentSignupSchema.parse(req.body);

  const existing = await prisma.user.findFirst({
    where: { email: { equals: data.email, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) throw new HttpError(409, 'An account with this email already exists.');

  const [institution, department, batch] = await Promise.all([
    prisma.institution.findUnique({ where: { id: data.institutionId }, select: { id: true } }),
    prisma.department.findUnique({ where: { id: data.departmentId }, select: { institutionId: true } }),
    prisma.batch.findUnique({ where: { id: data.batchId }, select: { institutionId: true, departmentId: true } }),
  ]);

  if (!institution) throw new HttpError(400, 'The selected institution does not exist.');
  if (!department) throw new HttpError(400, 'The selected department does not exist.');
  if (!batch) throw new HttpError(400, 'The selected batch does not exist.');
  if (department.institutionId !== data.institutionId) {
    throw new HttpError(400, 'The selected department does not belong to the chosen institution.');
  }
  if (batch.institutionId !== data.institutionId || batch.departmentId !== data.departmentId) {
    throw new HttpError(400, 'The selected batch does not belong to the chosen institution and department.');
  }

  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash: await hashPassword(data.password),
      role: 'STUDENT',
      student: {
        create: {
          institutionId: data.institutionId,
          departmentId: data.departmentId,
          batchId: data.batchId,
        },
      },
    },
  });

  const token = signToken({ userId: user.id, role: user.role });
  res.status(201).json({ token, user: publicUser(user) });
});

export const login = asyncHandler(async (req, res) => {
  const data = loginSchema.parse(req.body);

  // Case-insensitive lookup so accounts created before e-mails were
  // normalised can still sign in.
  const user = await prisma.user.findFirst({
    where: { email: { equals: data.email, mode: 'insensitive' } },
    include: USER_WITH_ADMIN_FLAG,
  });

  // Always run bcrypt (against a dummy hash when the user is unknown) so
  // response timing does not reveal which e-mails are registered.
  const validPassword = await verifyPassword(data.password, user?.passwordHash);
  if (!user || !validPassword) throw new HttpError(401, 'Invalid email or password.');

  markSeen(user.id);
  const token = signToken({ userId: user.id, role: user.role });
  res.json({ token, user: publicUser(user) });
});
