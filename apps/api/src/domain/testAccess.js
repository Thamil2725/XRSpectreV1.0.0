import { prisma } from '../config/prisma.js';
import { HttpError } from '../middleware/errorHandler.js';

const RANK = { VIEW: 1, EDIT: 2, OWNER: 3 };

// Who may see a test:
//   - its creator (admin or mentor) is the owner;
//   - an admin it was explicitly shared with gets exactly the granted level
//     (VIEW is read-only on the server, not just in the UI);
//   - admins oversee mentor-authored tests even without a share;
//   - legacy tests with no recorded creator stay accessible to admins.
// Any other admin gets nothing.
export async function getTestAccess(test, user) {
  if (!test) return null;

  const isAdminCreator = user.role === 'ADMIN' && !!test.adminId && test.adminId === user.adminId;
  const isMentorCreator = user.role === 'MENTOR' && !!test.mentorId && test.mentorId === user.mentorId;
  if (isAdminCreator || isMentorCreator) return 'OWNER';

  // loadTestWithAccess already filters shares to the current user.
  const share = (test.shares || [])[0];
  if (share) return share.accessLevel === 'EDIT' ? 'EDIT' : 'VIEW';

  if (user.role === 'ADMIN' && !test.adminId) return 'OWNER';

  return null;
}

export async function loadTestWithAccess(testId, user) {
  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: {
      institutionLinks: true,
      createdBy: { include: { user: { select: { id: true, name: true, email: true } } } },
      createdByMentor: { include: { user: { select: { id: true, name: true, email: true } } } },
      shares: { where: { userId: user.userId }, select: { accessLevel: true } },
    },
  });
  if (!test) return null;
  const access = await getTestAccess(test, user);
  if (!access) return null;
  return { test, access };
}

export async function assertTestAccess(testId, user, minLevel = 'EDIT') {
  const result = await loadTestWithAccess(testId, user);
  if (!result) throw new HttpError(404, 'Test not found.');
  if (RANK[result.access] < RANK[minLevel]) {
    throw new HttpError(403, 'You do not have permission to perform this action on this test.');
  }
  return { ...result.test, access: result.access };
}
