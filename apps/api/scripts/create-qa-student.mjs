// Temporary QA student so the browser can exercise the student flow.
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/lib/auth.js';

const EMAIL = 'qa@xrspectre.com';

const student = await prisma.student.findFirst({
  where: { user: { email: 'thamil@xrspectre.com' } },
  include: { institution: true, department: true, batch: true },
});

await prisma.user.deleteMany({ where: { email: EMAIL } });
await prisma.user.create({
  data: {
    name: 'QA Tester',
    email: EMAIL,
    passwordHash: await hashPassword('QaTester1234!'),
    role: 'STUDENT',
    student: {
      create: {
        institutionId: student.institutionId,
        departmentId: student.departmentId,
        batchId: student.batchId,
      },
    },
  },
});

console.log(`Created ${EMAIL} (password QaTester1234!) in ${student.batch.name}`);
await prisma.$disconnect();
