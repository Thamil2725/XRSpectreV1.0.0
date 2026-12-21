// Human-readable dates and durations for generated files (PDF / XLSX).
// They use the server's time zone, so set TZ (e.g. TZ=Asia/Kolkata) on
// the server to match where your users are; hosted platforms default to UTC.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/** "5 December 2026" */
export function formatDate(value) {
  const d = new Date(value);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "5 December 2026  3:07 PM" */
export function formatDateTime(value) {
  const d = new Date(value);
  const hours = d.getHours() % 12 || 12;
  const ampm = d.getHours() >= 12 ? 'PM' : 'AM';
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${formatDate(d)}  ${hours}:${minutes} ${ampm}`;
}

/** "1h 5m", "4m 12s", "9s" */
export function formatDuration(totalSeconds) {
  if (!totalSeconds || totalSeconds < 0) return '0s';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
