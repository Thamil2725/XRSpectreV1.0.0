// The create-test wizard is shared by admins and mentors. Derive the route
// prefix from the current URL so navigation stays inside the caller's role.
export function wizardBase(pathname) {
  return pathname.startsWith('/mentor') ? '/mentor' : '/admin';
}

export function wizardPath(pathname, suffix) {
  return `${wizardBase(pathname)}${suffix}`;
}
