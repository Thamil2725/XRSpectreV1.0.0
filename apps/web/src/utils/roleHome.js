// Where each role lands after signing in, or when it opens a page that
// belongs to another role.
const ROLE_HOME = {
  ADMIN: '/admin/tests',
  MENTOR: '/mentor/students',
  STUDENT: '/student/tests',
};

export function homeFor(role) {
  return ROLE_HOME[role] ?? '/login';
}
