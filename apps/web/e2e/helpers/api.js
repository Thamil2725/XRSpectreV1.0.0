import fs from 'node:fs';
import { ADMIN_EMAIL, ADMIN_PASSWORD, BACKEND_URL, STATE_FILE } from './env.js';

const API = `${BACKEND_URL}/api`;

export async function api(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let payload;
  try { payload = JSON.parse(text); } catch { payload = text; }
  if (!res.ok) {
    const err = new Error(`${method} ${path} → ${res.status}: ${payload?.error || text}`);
    err.status = res.status;
    err.payload = payload;
    throw err;
  }
  return payload;
}

export async function adminLogin() {
  if (!ADMIN_PASSWORD) throw new Error('No admin password: set ADMIN_PASSWORD in the backend .env or E2E_ADMIN_PASSWORD.');
  const data = await api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  return data.token;
}

export function getState() {
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

// Creates an isolated organisation + mentor + student + tests for the UI
// suite. Everything is removed again by cleanupSeed().
export async function seedApp() {
  const stamp = Date.now().toString(36);
  const password = 'E2ePassw0rd!123';
  const adminToken = await adminLogin();

  const institution = await api('POST', '/org/institutions', { token: adminToken, body: { name: `PW College ${stamp}` } });
  const department = await api('POST', '/org/departments', { token: adminToken, body: { name: `PW Dept ${stamp}`, institutionId: institution.id } });
  const batch = await api('POST', '/org/batches', { token: adminToken, body: { name: `PW Batch ${stamp}`, institutionId: institution.id, departmentId: department.id } });

  // A dedicated admin per run: the login limiter is keyed per account, so
  // reusing the seeded admin across runs would eventually return 429.
  const uiAdminEmail = `pw-admin-${stamp}@example.com`;
  const uiAdmin = await api('POST', '/admin/admins', {
    token: adminToken,
    body: { name: `PW Admin ${stamp}`, email: uiAdminEmail, password },
  });

  const mentorEmail = `pw-mentor-${stamp}@example.com`;
  const mentor = await api('POST', '/admin/mentors', {
    token: adminToken,
    body: { name: `PW Mentor ${stamp}`, email: mentorEmail, password },
  });
  await api('PATCH', `/admin/mentors/${mentor.id}/contract`, {
    token: adminToken,
    body: {
      institutionId: institution.id,
      departmentIds: [department.id],
      batchIds: [batch.id],
      contractStart: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      contractEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });

  const studentEmail = `pw-student-${stamp}@example.com`;
  const student = await api('POST', '/auth/signup/student', {
    body: { name: `PW Student ${stamp}`, email: studentEmail, password, institutionId: institution.id, departmentId: department.id, batchId: batch.id },
  });

  // A second student, used for the timer-expiry test so the main attempt
  // stays available for the full exam flow.
  const student2Email = `pw-student2-${stamp}@example.com`;
  await api('POST', '/auth/signup/student', {
    body: { name: `PW Student Two ${stamp}`, email: student2Email, password, institutionId: institution.id, departmentId: department.id, batchId: batch.id },
  });

  // A third student for the per-question timer test.
  const student3Email = `pw-student3-${stamp}@example.com`;
  await api('POST', '/auth/signup/student', {
    body: { name: `PW Student Three ${stamp}`, email: student3Email, password, institutionId: institution.id, departmentId: department.id, batchId: batch.id },
  });

  const financeSmartBatch = await api('POST', '/org/smart-batches', {
    token: adminToken,
    body: { name: `PW Finance Smart ${stamp}`, institutionId: institution.id, departmentIds: [department.id], batchIds: [batch.id] },
  });

  const mentorLogin = await api('POST', '/auth/login', { body: { email: mentorEmail, password } });
  const mentorToken = mentorLogin.token;

  const audience = { institutionIds: [institution.id], departmentIds: [department.id], batchIds: [batch.id] };

  // A live test (published by the admin) for the student flow.
  const liveTestTitle = `PW Live Test ${stamp}`;
  const liveTest = await api('POST', '/mentor/tests', { token: mentorToken, body: { title: liveTestTitle, ...audience } });
  await api('POST', `/mentor/tests/${liveTest.id}/questions`, {
    token: mentorToken,
    body: {
      title: 'Echo the input',
      statement: 'Print the input back to stdout.',
      points: 10,
      timeAllottedMinutes: 20,
      difficulty: 'EASY',
      constraints: [],
      type: 'CODING',
      testCases: [{ input: '42', output: '42', isSample: true }],
      timeLimitSecs: 5,
      memoryLimitMB: 256,
    },
  });
  await api('POST', `/mentor/tests/${liveTest.id}/questions`, {
    token: mentorToken,
    body: {
      title: 'Double it',
      statement: 'Read an integer and print its double.',
      points: 10,
      timeAllottedMinutes: 20,
      difficulty: 'EASY',
      type: 'CODING',
      testCases: [{ input: '21', output: '42', isSample: true }],
    },
  });
  await api('POST', `/mentor/tests/${liveTest.id}/submit`, {
    token: mentorToken,
    body: {
      startTime: new Date(Date.now() - 60 * 1000).toISOString(),
      endTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    },
  });
  await api('POST', `/admin/tests/${liveTest.id}/approve`, { token: adminToken, body: {} });

  // A draft owned by the mentor, used on the mentor test list.
  const draftTestTitle = `PW Draft Test ${stamp}`;
  await api('POST', '/mentor/tests', { token: mentorToken, body: { title: draftTestTitle, ...audience } });

  const state = {
    stamp,
    password,
    adminToken,
    mentorToken,
    uiAdminEmail,
    uiAdminUserId: uiAdmin.id,
    institutionId: institution.id,
    institutionName: institution.name,
    departmentId: department.id,
    departmentName: department.name,
    batchId: batch.id,
    batchName: batch.name,
    mentorId: mentor.id,
    mentorName: mentor.name,
    mentorEmail,
    studentName: student.user.name,
    studentEmail,
    studentToken: student.token,
    student2Email,
    student3Email,
    financeSmartBatchName: financeSmartBatch.name,
    liveTestId: liveTest.id,
    liveTestTitle,
    draftTestTitle,
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  return state;
}

export async function cleanupSeed() {
  let state;
  try { state = getState(); } catch { return; }
  try { await api('DELETE', '/mentor/tests', { token: state.mentorToken }); } catch { /* already gone */ }
  try { await api('DELETE', `/org/institutions/${state.institutionId}?force=true`, { token: state.adminToken }); } catch { /* already gone */ }
  // Remove the per-run admins (the one the suite logs in as and any admin
  // created through the UI) with the seeded super-admin account.
  try {
    const admins = await api('GET', '/admin/admins', { token: state.adminToken });
    for (const a of admins) {
      if (/^pw-(admin|created-admin)-/.test(a.email)) {
        try { await api('DELETE', `/admin/admins/${a.id}`, { token: state.adminToken }); } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
  try { fs.unlinkSync(STATE_FILE); } catch { /* ignore */ }
}
