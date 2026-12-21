#!/usr/bin/env node
// Full end-to-end API test for XRSpectre.
//
// Requires the API to be running and the database reachable with the same
// configuration as the server (.env in the backend folder is loaded here).
//
//   node scripts/e2e-smoke.mjs
//
// The script creates an isolated E2E institution / mentors / admins / student
// and a handful of tests, exercises the app's flows, then deletes everything
// it created (best effort in a finally block).

import 'dotenv/config';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:4000').replace(/\/+$/, '');
const API = `${BASE_URL}/api`;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@xrspectre.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

if (!ADMIN_PASSWORD) {
  console.error('Set ADMIN_PASSWORD (or E2E_ADMIN_PASSWORD) before running this script.');
  process.exit(1);
}

const stamp = Date.now().toString(36);
const PASSWORD = 'E2ePassw0rd!123';
const FINGERPRINT = `e2e-fingerprint-${stamp}`;
const INSTITUTION_NAME = `E2E College ${stamp}`;
const DEPARTMENT_NAME = `E2E Dept ${stamp}`;
const BATCH_NAME = `E2E Batch ${stamp}`;

// ── Session state ─────────────────────────────────────────────────────────
let adminToken = null;
let mentorToken = null;
let secondMentorToken = null;
let secondAdminToken = null;
let studentToken = null;

// ── Records created (for cleanup / later assertions) ─────────────────────
let institutionId = null;
let departmentId = null;
let batchId = null;
let outOfScopeDeptId = null;
let mentorId = null;
let mentorName = null;
let secondMentorId = null;
let secondAdminUserId = null;
let adminTestId = null;
let poolId = null;
let poolCategoryId = null;
let poolQuestionId = null;
let mentorContractId = null;
let mentorTestsDeleted = false;

const results = [];

function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  const suffix = !ok && detail !== undefined ? `  →  ${JSON.stringify(detail).slice(0, 400)}` : '';
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${suffix}`);
  return !!ok;
}

function must(name, ok, detail) {
  if (!check(name, ok, detail)) throw new Error(`Setup step failed: ${name}`);
}

async function request(method, path, { token, body, headers = {}, raw = false } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let payload = null;
  if (raw) {
    payload = { bytes: (await res.arrayBuffer()).byteLength, contentType: res.headers.get('content-type') };
  } else {
    const text = await res.text();
    try { payload = JSON.parse(text); } catch { payload = text; }
  }
  return { status: res.status, payload, contentType: res.headers.get('content-type') };
}

async function cleanup() {
  if (mentorToken && !mentorTestsDeleted) {
    await request('DELETE', '/mentor/tests', { token: mentorToken }).catch(() => {});
  }
  if (adminToken && adminTestId) await request('DELETE', `/admin/tests/${adminTestId}`, { token: adminToken }).catch(() => {});
  if (adminToken && poolId) await request('DELETE', `/admin/pools/${poolId}`, { token: adminToken }).catch(() => {});
  if (adminToken && institutionId) {
    await request('DELETE', `/org/institutions/${institutionId}?force=true`, { token: adminToken }).catch(() => {});
  }
  if (adminToken && secondMentorId) {
    await request('DELETE', `/admin/mentors/${secondMentorId}`, { token: adminToken }).catch(() => {});
  }
  if (adminToken && secondAdminUserId) {
    await request('DELETE', `/admin/admins/${secondAdminUserId}`, { token: adminToken }).catch(() => {});
  }
}

let failure = null;
try {
  // ═══ Auth & setup ═══════════════════════════════════════════════════════
  const adminLogin = await request('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  must('admin can log in', adminLogin.status === 200 && !!adminLogin.payload?.token, adminLogin.payload);
  adminToken = adminLogin.payload.token;

  const me = await request('GET', '/auth/me', { token: adminToken });
  check('GET /auth/me returns the admin', me.status === 200 && me.payload?.role === 'ADMIN', me.payload);

  const badLogin = await request('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: 'wrong-password' } });
  check('wrong password is rejected (401)', badLogin.status === 401, badLogin.payload);

  const anonymous = await request('GET', '/mentor/tests');
  check('unauthenticated request is rejected (401)', anonymous.status === 401, anonymous.payload);

  const health = await fetch(`${BASE_URL}/health`).then((r) => r.json()).catch(() => null);
  check('health endpoint is ok', health?.status === 'ok' && health?.db === 'connected', health);

  const unknown = await request('GET', '/does-not-exist');
  check('unknown API route returns 404', unknown.status === 404, unknown.payload);

  const testCredentials = await request('GET', '/auth/test-credentials');
  check('demo credential endpoint is gone (404)', testCredentials.status === 404, testCredentials.payload);

  const arrayQuery = await request('GET', '/admin/tests?sort=a&sort=b', { token: adminToken });
  check('repeated query parameters are rejected (400)', arrayQuery.status === 400, arrayQuery.payload);

  const badJson = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":' });
  check('malformed JSON body is rejected (400)', badJson.status === 400, badJson.status);

  const badSignup = await request('POST', '/auth/signup/student', { body: { name: 'x' } });
  check('validation errors name the offending field', badSignup.status === 400 && /^Validation failed: \w+/.test(badSignup.payload?.error ?? ''), badSignup.payload);

  // ═══ Organisation ══════════════════════════════════════════════════════
  const inst = await request('POST', '/org/institutions', { token: adminToken, body: { name: INSTITUTION_NAME } });
  must('admin creates institution', inst.status === 201 && !!inst.payload?.id, inst.payload);
  institutionId = inst.payload.id;

  const dept = await request('POST', '/org/departments', { token: adminToken, body: { name: DEPARTMENT_NAME, institutionId } });
  must('admin creates department', dept.status === 201 && !!dept.payload?.id, dept.payload);
  departmentId = dept.payload.id;

  const batch = await request('POST', '/org/batches', { token: adminToken, body: { name: BATCH_NAME, institutionId, departmentId } });
  must('admin creates batch', batch.status === 201 && !!batch.payload?.id, batch.payload);
  batchId = batch.payload.id;

  const outDept = await request('POST', '/org/departments', { token: adminToken, body: { name: `E2E Out-of-scope ${stamp}`, institutionId } });
  must('admin creates an out-of-scope department', outDept.status === 201 && !!outDept.payload?.id, outDept.payload);
  outOfScopeDeptId = outDept.payload.id;

  const institutions = await request('GET', '/org/institutions');
  check('institution appears in the public org list', Array.isArray(institutions.payload) && institutions.payload.some((i) => i.id === institutionId));
  const departments = await request('GET', `/org/departments?institutionId=${institutionId}`);
  check('department appears in the org list', Array.isArray(departments.payload) && departments.payload.some((d) => d.id === departmentId));
  const batches = await request('GET', `/org/batches?departmentId=${departmentId}`);
  check('batch appears in the org list', Array.isArray(batches.payload) && batches.payload.some((b) => b.id === batchId));

  const smart = await request('POST', '/org/smart-batches', {
    token: adminToken,
    body: { name: `E2E Smart ${stamp}`, institutionId, departmentIds: [departmentId], batchIds: [batchId] },
  });
  must('admin creates a smart batch', smart.status === 201 && !!smart.payload?.id, smart.payload);
  const smartList = await request('GET', `/org/smart-batches?institutionId=${institutionId}`, { token: adminToken });
  check('smart batch appears in the list', Array.isArray(smartList.payload) && smartList.payload.some((s) => s.id === smart.payload.id));
  const anonymousSmartList = await request('GET', `/org/smart-batches?institutionId=${institutionId}`);
  check('smart batches are not listed anonymously (401)', anonymousSmartList.status === 401, anonymousSmartList.payload);
  const smartDelete = await request('DELETE', `/org/smart-batches/${smart.payload.id}`, { token: adminToken });
  check('admin deletes the smart batch', smartDelete.status === 204, smartDelete.payload);

  // ═══ People ════════════════════════════════════════════════════════════
  const mentor = await request('POST', '/admin/mentors', {
    token: adminToken,
    body: { name: `E2E Mentor ${stamp}`, email: `e2e-mentor-${stamp}@example.com`, password: PASSWORD },
  });
  must('admin creates mentor', mentor.status === 201 && !!mentor.payload?.id, mentor.payload);
  mentorId = mentor.payload.id;
  mentorName = mentor.payload.name;

  const now = Date.now();
  const contractStart = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const contractEnd = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
  const contract = await request('PATCH', `/admin/mentors/${mentorId}/contract`, {
    token: adminToken,
    body: { institutionId, departmentIds: [departmentId], batchIds: [batchId], contractStart, contractEnd },
  });
  must('admin assigns mentor contract scope', contract.status === 200, contract.payload);

  const badContract = await request('PATCH', `/admin/mentors/${mentorId}/contract`, {
    token: adminToken,
    body: {
      institutionId,
      departmentIds: [departmentId],
      batchIds: [batchId],
      contractStart: new Date().toISOString(),
      contractEnd: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  check('contract end before start is rejected (400)', badContract.status === 400, badContract.payload);

  const mentorDetail = await request('GET', `/admin/mentors/${mentorId}`, { token: adminToken });
  check('admin can read mentor details', mentorDetail.status === 200 && mentorDetail.payload?.id === mentorId, mentorDetail.payload);
  mentorContractId = mentorDetail.payload?.activeContractId ?? mentorDetail.payload?.contracts?.[0]?.id ?? null;

  const secondMentor = await request('POST', '/admin/mentors', {
    token: adminToken,
    body: { name: `E2E NoContract ${stamp}`, email: `e2e-nocontract-${stamp}@example.com`, password: PASSWORD },
  });
  must('admin creates a second (contract-less) mentor', secondMentor.status === 201 && !!secondMentor.payload?.id, secondMentor.payload);
  secondMentorId = secondMentor.payload.id;

  const secondAdmin = await request('POST', '/admin/admins', {
    token: adminToken,
    body: { name: `E2E Admin ${stamp}`, email: `e2e-admin-${stamp}@example.com`, password: PASSWORD },
  });
  must('admin creates a second admin', secondAdmin.status === 201 && !!secondAdmin.payload?.id, secondAdmin.payload);
  secondAdminUserId = secondAdmin.payload.id;

  const adminsList = await request('GET', '/admin/admins', { token: adminToken });
  check('admin list contains both admins', Array.isArray(adminsList.payload) && adminsList.payload.some((a) => a.id === secondAdminUserId) && adminsList.payload.length >= 2);

  const studentSignup = await request('POST', '/auth/signup/student', {
    body: {
      name: `E2E Student ${stamp}`,
      email: `e2e-student-${stamp}@example.com`,
      password: PASSWORD,
      institutionId,
      departmentId,
      batchId,
    },
  });
  must('student can sign up', studentSignup.status === 201 && !!studentSignup.payload?.token, studentSignup.payload);
  studentToken = studentSignup.payload.token;

  const mentorLogin = await request('POST', '/auth/login', {
    body: { email: `e2e-mentor-${stamp}@example.com`, password: PASSWORD },
  });
  must('mentor can log in', mentorLogin.status === 200 && !!mentorLogin.payload?.token, mentorLogin.payload);
  mentorToken = mentorLogin.payload.token;

  const secondMentorLogin = await request('POST', '/auth/login', {
    body: { email: `e2e-nocontract-${stamp}@example.com`, password: PASSWORD },
  });
  must('second mentor can log in', secondMentorLogin.status === 200 && !!secondMentorLogin.payload?.token, secondMentorLogin.payload);
  secondMentorToken = secondMentorLogin.payload.token;

  const secondAdminLogin = await request('POST', '/auth/login', {
    body: { email: `e2e-admin-${stamp}@example.com`, password: PASSWORD },
  });
  must('second admin can log in', secondAdminLogin.status === 200 && !!secondAdminLogin.payload?.token, secondAdminLogin.payload);
  secondAdminToken = secondAdminLogin.payload.token;

  const heartbeat = await request('POST', '/auth/heartbeat', { token: mentorToken });
  check('authenticated heartbeat works', heartbeat.status === 204, heartbeat.payload);

  // Brute-force protection counts failed sign-ins only.
  const loginStatuses = async (email, password, times) => {
    const statuses = [];
    for (let i = 0; i < times; i++) statuses.push((await request('POST', '/auth/login', { body: { email, password } })).status);
    return statuses;
  };
  const repeated = await loginStatuses(`e2e-admin-${stamp}@example.com`, PASSWORD, 11);
  check('signing in repeatedly is not rate limited', repeated.every((s) => s === 200), repeated);
  const failedLogins = await loginStatuses(`e2e-lockout-${stamp}@example.com`, 'wrong-password', 11);
  check('an account is locked after 10 failed sign-ins (429)', failedLogins.slice(0, 10).every((s) => s === 401) && failedLogins[10] === 429, failedLogins);

  const noContract = await request('GET', '/mentor/tests', { token: secondMentorToken });
  check('mentor without an active contract is blocked from test routes', noContract.status === 403, noContract.payload);

  const mentorOnAdmin = await request('GET', '/admin/tests/mentor-submissions', { token: mentorToken });
  check('mentor is blocked from admin review endpoints', mentorOnAdmin.status === 403, mentorOnAdmin.payload);
  const studentOnMentor = await request('GET', '/mentor/tests', { token: studentToken });
  check('student is blocked from mentor endpoints', studentOnMentor.status === 403, studentOnMentor.payload);

  // ═══ Question pools ════════════════════════════════════════════════════
  const pool = await request('POST', '/admin/pools', { token: adminToken, body: { name: `E2E Pool ${stamp}`, description: 'E2E pool' } });
  must('admin creates a question pool', pool.status === 201 && !!pool.payload?.id, pool.payload);
  poolId = pool.payload.id;

  const poolCategory = await request('POST', `/admin/pools/${poolId}/categories`, { token: adminToken, body: { name: 'Basics' } });
  must('admin creates a pool category', poolCategory.status === 201 && !!poolCategory.payload?.id, poolCategory.payload);
  poolCategoryId = poolCategory.payload.id;

  const poolQuestion = await request('POST', `/admin/pools/${poolId}/questions`, {
    token: adminToken,
    body: {
      categoryId: poolCategoryId,
      title: 'Echo the input',
      statement: 'Print the input.',
      points: 10,
      timeAllottedMinutes: 10,
      difficulty: 'EASY',
      testCases: [{ input: '7', output: '7', isSample: true }],
    },
  });
  must('admin adds a pool question', poolQuestion.status === 201 && !!poolQuestion.payload?.id, poolQuestion.payload);
  poolQuestionId = poolQuestion.payload.id;

  const poolList = await request('GET', '/admin/pools', { token: adminToken });
  check('pool appears in the pool list', Array.isArray(poolList.payload) && poolList.payload.some((p) => p.id === poolId));
  const poolDetail = await request('GET', `/admin/pools/${poolId}`, { token: adminToken });
  check('admin reads pool details', poolDetail.status === 200 && poolDetail.payload?.id === poolId, poolDetail.payload);
  const poolCategories = await request('GET', `/admin/pools/${poolId}/categories`, { token: adminToken });
  check('pool categories are listed', Array.isArray(poolCategories.payload) && poolCategories.payload.some((c) => c.id === poolCategoryId));
  const poolQuestions = await request('GET', `/admin/pools/${poolId}/questions`, { token: adminToken });
  check('pool questions are listed', Array.isArray(poolQuestions.payload) && poolQuestions.payload.some((q) => q.id === poolQuestionId));
  const poolUpdate = await request('PATCH', `/admin/pools/${poolId}`, { token: adminToken, body: { description: 'Updated E2E pool' } });
  check('admin updates the pool', poolUpdate.status === 200 && poolUpdate.payload?.description === 'Updated E2E pool', poolUpdate.payload);
  const poolQuestionUpdate = await request('PATCH', `/admin/pools/questions/${poolQuestionId}`, { token: adminToken, body: { title: 'Echo input (updated)' } });
  check('admin updates the pool question', poolQuestionUpdate.status === 200 && poolQuestionUpdate.payload?.title === 'Echo input (updated)', poolQuestionUpdate.payload);

  const mentorPools = await request('GET', '/admin/pools', { token: mentorToken });
  check('mentor can read pools', mentorPools.status === 200, mentorPools.payload);
  const mentorPoolCreate = await request('POST', '/admin/pools', { token: mentorToken, body: { name: `Nope ${stamp}` } });
  check('mentor cannot create pools (403)', mentorPoolCreate.status === 403, mentorPoolCreate.payload);

  // ═══ Admin test CRUD + sharing ═════════════════════════════════════════
  const adminTest = await request('POST', '/admin/tests', {
    token: adminToken,
    body: { title: `E2E Admin Test ${stamp}`, institutionIds: [institutionId], departmentIds: [departmentId], batchIds: [batchId] },
  });
  must('admin creates a test', adminTest.status === 201 && !!adminTest.payload?.id, adminTest.payload);
  adminTestId = adminTest.payload.id;

  const adminAllTests = await request('GET', '/admin/tests', { token: adminToken });
  const adminOwnEntry = Array.isArray(adminAllTests.payload) ? adminAllTests.payload.find((t) => t.id === adminTestId) : null;
  check('admin All tests lists the admin-owned test', !!adminOwnEntry, adminAllTests.payload);
  check('admin-owned test shows the admin as owner', adminOwnEntry?.isOwner === true && adminOwnEntry?.ownerRole === 'ADMIN' && adminOwnEntry?.access === 'OWNER', adminOwnEntry && { isOwner: adminOwnEntry.isOwner, ownerRole: adminOwnEntry.ownerRole, access: adminOwnEntry.access });

  const adminTestDetails = await request('GET', `/admin/tests/${adminTestId}`, { token: adminToken });
  check('admin reads test details', adminTestDetails.status === 200 && adminTestDetails.payload?.id === adminTestId, adminTestDetails.payload);

  const audienceUpdate = await request('PATCH', `/admin/tests/${adminTestId}/audience`, {
    token: adminToken,
    body: { title: `E2E Admin Test ${stamp} (edited)`, institutionIds: [institutionId], departmentIds: [departmentId], batchIds: [batchId] },
  });
  check('admin updates the test audience/title', audienceUpdate.status === 200 && audienceUpdate.payload?.title?.includes('(edited)'), audienceUpdate.payload);

  const throwawayQuestion = await request('POST', `/admin/tests/${adminTestId}/questions`, {
    token: adminToken,
    body: { title: 'Throwaway', statement: 'Temporary.', testCases: [{ input: '1', output: '1', isSample: true }] },
  });
  must('admin adds a question to the test', throwawayQuestion.status === 201 && !!throwawayQuestion.payload?.id, throwawayQuestion.payload);
  const throwawayUpdate = await request('PATCH', `/admin/tests/${adminTestId}/questions/${throwawayQuestion.payload.id}`, { token: adminToken, body: { title: 'Throwaway edited' } });
  check('admin updates the question', throwawayUpdate.status === 200 && throwawayUpdate.payload?.title === 'Throwaway edited', throwawayUpdate.payload);
  const throwawayDelete = await request('DELETE', `/admin/tests/${adminTestId}/questions/${throwawayQuestion.payload.id}`, { token: adminToken });
  check('admin removes the question', [200, 204].includes(throwawayDelete.status), throwawayDelete.payload);

  const badSchedule = await request('POST', `/admin/tests/${adminTestId}/schedule`, {
    token: adminToken,
    body: { startTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(), endTime: new Date().toISOString() },
  });
  check('scheduling with an end before the start is rejected (400)', badSchedule.status === 400, badSchedule.payload);

  const share = await request('POST', `/admin/tests/${adminTestId}/shares`, {
    token: adminToken,
    body: { userId: secondAdminUserId, accessLevel: 'VIEW' },
  });
  must('admin shares the test with the second admin as VIEW', share.status === 201 && !!share.payload?.id, share.payload);

  const sharedRead = await request('GET', `/admin/tests/${adminTestId}`, { token: secondAdminToken });
  check('VIEW share can read the test', sharedRead.status === 200, sharedRead.payload);
  const sharedEdit = await request('PATCH', `/admin/tests/${adminTestId}/audience`, {
    token: secondAdminToken,
    body: { institutionIds: [institutionId], departmentIds: [departmentId], batchIds: [batchId] },
  });
  check('VIEW share cannot edit the test (403)', sharedEdit.status === 403, sharedEdit.payload);
  const sharedShares = await request('POST', `/admin/tests/${adminTestId}/shares`, {
    token: secondAdminToken,
    body: { userId: secondAdminUserId, accessLevel: 'EDIT' },
  });
  check('VIEW share cannot manage shares (403)', sharedShares.status === 403, sharedShares.payload);
  const sharedList = await request('GET', '/admin/tests', { token: secondAdminToken });
  const sharedEntry = Array.isArray(sharedList.payload) ? sharedList.payload.find((t) => t.id === adminTestId) : null;
  check('shared test shows as shared (VIEW) in the second admin list', sharedEntry?.sharedWithMe === true && sharedEntry?.access === 'VIEW', sharedEntry && { access: sharedEntry.access, sharedWithMe: sharedEntry.sharedWithMe });

  const upgraded = await request('PATCH', `/admin/tests/${adminTestId}/shares/${share.payload.id}`, {
    token: adminToken,
    body: { accessLevel: 'EDIT' },
  });
  check('owner can upgrade the share to EDIT', upgraded.status === 200, upgraded.payload);
  const sharedEditNow = await request('PATCH', `/admin/tests/${adminTestId}/audience`, {
    token: secondAdminToken,
    body: { institutionIds: [institutionId], departmentIds: [departmentId], batchIds: [batchId] },
  });
  check('EDIT share can edit the test', sharedEditNow.status === 200, sharedEditNow.payload);

  const shareList = await request('GET', `/admin/tests/${adminTestId}/shares`, { token: adminToken });
  check('share list contains the second admin', Array.isArray(shareList.payload) && shareList.payload.some((s) => s.userId === secondAdminUserId));
  const shareRemove = await request('DELETE', `/admin/tests/${adminTestId}/shares/${share.payload.id}`, { token: adminToken });
  check('owner removes the share', [200, 204].includes(shareRemove.status), shareRemove.payload);
  const sharedAfterRemove = await request('GET', `/admin/tests/${adminTestId}`, { token: secondAdminToken });
  check('access is revoked after removing the share (404)', sharedAfterRemove.status === 404, sharedAfterRemove.payload);

  const adminTestDelete = await request('DELETE', `/admin/tests/${adminTestId}`, { token: adminToken });
  check('admin deletes the draft test', adminTestDelete.status === 204, adminTestDelete.payload);
  adminTestId = null;

  // ═══ Mentor authors a test ════════════════════════════════════════════
  const mentorTest = await request('POST', '/mentor/tests', {
    token: mentorToken,
    body: { title: `E2E Test ${stamp}`, institutionIds: [institutionId], departmentIds: [departmentId], batchIds: [batchId] },
  });
  must('mentor creates a test', mentorTest.status === 201 && !!mentorTest.payload?.id, mentorTest.payload);
  const testId = mentorTest.payload.id;

  const codingQuestion = await request('POST', `/mentor/tests/${testId}/questions`, {
    token: mentorToken,
    body: {
      title: 'Echo',
      statement: 'Print the input.',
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
  must('mentor adds a coding question', codingQuestion.status === 201 && !!codingQuestion.payload?.id, codingQuestion.payload);

  const subjectiveQuestion = await request('POST', `/mentor/tests/${testId}/questions`, {
    token: mentorToken,
    body: {
      title: 'Explain',
      statement: 'Explain your approach.',
      points: 5,
      timeAllottedMinutes: 10,
      difficulty: 'EASY',
      type: 'SUBJECTIVE',
      modelAnswer: 'A good explanation.',
    },
  });
  must('mentor adds a subjective question', subjectiveQuestion.status === 201 && !!subjectiveQuestion.payload?.id, subjectiveQuestion.payload);

  const mentorList = await request('GET', '/mentor/tests', { token: mentorToken });
  const ownEntry = Array.isArray(mentorList.payload) ? mentorList.payload.find((t) => t.id === testId) : null;
  check('mentor sees his test as owner (access=OWNER, isOwner=true)', ownEntry?.isOwner === true && ownEntry?.access === 'OWNER', ownEntry && { access: ownEntry.access, isOwner: ownEntry.isOwner });

  const draftReviews = await request('GET', '/admin/tests/mentor-submissions', { token: adminToken });
  check('draft mentor test is hidden from admin mentor reviews', Array.isArray(draftReviews.payload) && !draftReviews.payload.some((t) => t.id === testId), draftReviews.payload);
  const adminListDraft = await request('GET', '/admin/tests', { token: adminToken });
  check('draft mentor test is hidden from admin All tests', Array.isArray(adminListDraft.payload) && !adminListDraft.payload.some((t) => t.id === testId), adminListDraft.payload);

  // ═══ Submit for review → approve ══════════════════════════════════════
  const startTime = new Date(Date.now() - 60 * 1000).toISOString();
  const endTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const draftPublish = await request('POST', `/mentor/tests/${testId}/schedule`, { token: mentorToken, body: { startTime, endTime } });
  check('mentor cannot publish a draft by scheduling it (403)', draftPublish.status === 403, draftPublish.payload);
  const draftReopen = await request('POST', `/mentor/tests/${testId}/reopen`, {
    token: mentorToken,
    body: { startTime, endTime, departmentIds: [departmentId], batchIds: [batchId] },
  });
  check('mentor cannot publish a draft by reopening it (400)', draftReopen.status === 400, draftReopen.payload);
  const badQuestion = await request('POST', `/mentor/tests/${testId}/questions`, {
    token: mentorToken,
    body: { title: 'Bad signature', statement: 'x', functionSignature: { name: 'not valid', params: [] } },
  });
  check('invalid function signatures are rejected (400)', badQuestion.status === 400 && /functionSignature\.name/.test(badQuestion.payload?.error ?? ''), badQuestion.payload);

  // Submit, then edit while in review: the edit sends the test back to draft.
  const firstSubmit = await request('POST', `/mentor/tests/${testId}/submit`, { token: mentorToken, body: { startTime, endTime } });
  must('mentor submits the test for review', firstSubmit.status === 200 && firstSubmit.payload?.status === 'PENDING_REVIEW', firstSubmit.payload);
  const pendingEntry = (await request('GET', '/mentor/tests', { token: mentorToken })).payload?.find?.((t) => t.id === testId);
  check('a test in review is listed as PENDING_REVIEW', pendingEntry?.displayStatus === 'PENDING_REVIEW', pendingEntry && { displayStatus: pendingEntry.displayStatus });
  const pendingPublish = await request('POST', `/mentor/tests/${testId}/schedule`, { token: mentorToken, body: { startTime, endTime } });
  check('mentor cannot schedule a test that is in review (403)', pendingPublish.status === 403, pendingPublish.payload);
  const resubmitWhilePending = await request('POST', `/mentor/tests/${testId}/submit`, { token: mentorToken, body: { startTime, endTime } });
  check('a test already in review cannot be submitted again (400)', resubmitWhilePending.status === 400, resubmitWhilePending.payload);

  const extraQuestion = await request('POST', `/mentor/tests/${testId}/questions`, {
    token: mentorToken,
    body: { title: 'Extra', statement: 'Added during review.', type: 'SUBJECTIVE', modelAnswer: 'x' },
  });
  check('mentor can still edit a test in review', extraQuestion.status === 201, extraQuestion.payload);
  const afterEdit = await request('GET', `/mentor/tests/${testId}`, { token: mentorToken });
  check('editing a test in review sends it back to draft', afterEdit.payload?.status === 'DRAFT', afterEdit.payload && { status: afterEdit.payload.status });
  const extraRemoved = await request('DELETE', `/mentor/tests/${testId}/questions/${extraQuestion.payload?.id}`, { token: mentorToken });
  check('mentor removes a question from the draft', extraRemoved.status === 204, extraRemoved.payload);
  const submitted = await request('POST', `/mentor/tests/${testId}/submit`, { token: mentorToken, body: { startTime, endTime } });
  check('mentor submits test for review', submitted.status === 200 && submitted.payload?.status === 'PENDING_REVIEW', submitted.payload);

  const studentListPending = await request('GET', '/student/tests', { token: studentToken });
  check('unpublished mentor test is hidden from students', Array.isArray(studentListPending.payload) && !studentListPending.payload.some((t) => t.id === testId), studentListPending.payload);

  const reviews = await request('GET', '/admin/tests/mentor-submissions', { token: adminToken });
  const reviewEntry = Array.isArray(reviews.payload) ? reviews.payload.find((t) => t.id === testId) : null;
  check('submitted mentor test appears in admin mentor reviews', !!reviewEntry, reviews.payload);
  check('mentor review list no longer exposes interactions', reviewEntry && !('interactions' in reviewEntry), reviewEntry && Object.keys(reviewEntry));

  const adminAllWithMentor = await request('GET', '/admin/tests', { token: adminToken });
  const mentorOwnedEntry = Array.isArray(adminAllWithMentor.payload) ? adminAllWithMentor.payload.find((t) => t.id === testId) : null;
  check('submitted mentor test appears in admin All tests', !!mentorOwnedEntry, adminAllWithMentor.payload);
  check('admin All tests shows the mentor as owner', mentorOwnedEntry?.ownerRole === 'MENTOR' && mentorOwnedEntry?.ownerName === mentorName, mentorOwnedEntry && { ownerName: mentorOwnedEntry.ownerName, ownerRole: mentorOwnedEntry.ownerRole });

  const reviewDetail = await request('GET', `/admin/tests/${testId}/review-detail`, { token: adminToken });
  check('admin can open the review detail', reviewDetail.status === 200 && reviewDetail.payload?.id === testId, reviewDetail.payload);
  check('review detail no longer contains messages', reviewDetail.payload && !('messages' in reviewDetail.payload), reviewDetail.payload && Object.keys(reviewDetail.payload));

  const requestChanges = await request('POST', `/admin/tests/${testId}/request-changes`, { token: adminToken, body: { message: 'e2e' } });
  check('request-changes endpoint is removed (404)', requestChanges.status === 404, requestChanges.payload);
  const sendMessage = await request('POST', `/admin/tests/${testId}/messages`, { token: adminToken, body: { message: 'e2e' } });
  check('admin review message endpoint is removed (404)', sendMessage.status === 404, sendMessage.payload);

  const approved = await request('POST', `/admin/tests/${testId}/approve`, { token: adminToken, body: {} });
  check('admin approves & publishes the mentor test', approved.status === 200 && approved.payload?.status === 'SCHEDULED', approved.payload);
  const approveTwice = await request('POST', `/admin/tests/${testId}/approve`, { token: adminToken, body: {} });
  check('an approved test cannot be approved again (400)', approveTwice.status === 400, approveTwice.payload);

  const liveEdit = await request('POST', `/mentor/tests/${testId}/questions`, {
    token: mentorToken,
    body: { title: 'Late', statement: 'Added after the start.', type: 'SUBJECTIVE', modelAnswer: 'x' },
  });
  // Once published, the mentor owner has the same rights as an admin:
  // adding a question works and the test stays published (no re-review).
  check('mentor can add a question to a published test (201)', liveEdit.status === 201, liveEdit.payload);
  const afterLiveEdit = await request('GET', `/mentor/tests/${testId}`, { token: mentorToken });
  check('adding to a published test keeps it published', afterLiveEdit.payload?.status === 'SCHEDULED', afterLiveEdit.payload && { status: afterLiveEdit.payload.status });
  const liveSubmit = await request('POST', `/mentor/tests/${testId}/submit`, { token: mentorToken, body: {} });
  check('a started test cannot be sent back to review (400)', liveSubmit.status === 400, liveSubmit.payload);
  const proctoringOff = await request('POST', `/mentor/tests/${testId}/schedule`, {
    token: mentorToken,
    body: { startTime, endTime, securityEnabled: !approved.payload?.securityEnabled },
  });
  check('mentor can change proctoring of an approved test (200)', proctoringOff.status === 200 && proctoringOff.payload?.securityEnabled === !approved.payload?.securityEnabled, proctoringOff.payload);

  const studentListPublished = await request('GET', '/student/tests', { token: studentToken });
  check('published mentor test is visible to students', Array.isArray(studentListPublished.payload) && studentListPublished.payload.some((t) => t.id === testId), studentListPublished.payload);

  const listAfterPublish = await request('GET', '/mentor/tests', { token: mentorToken });
  const publishedEntry = Array.isArray(listAfterPublish.payload) ? listAfterPublish.payload.find((t) => t.id === testId) : null;
  check('mentor still owns the test after admin publishes it', publishedEntry?.isOwner === true && publishedEntry?.access === 'OWNER', publishedEntry && { access: publishedEntry.access, isOwner: publishedEntry.isOwner });

  // ═══ Mentor extends / reopens the published test ══════════════════════
  const extendedEnd = new Date(Date.now() + 90 * 60 * 1000).toISOString();
  const extended = await request('POST', `/mentor/tests/${testId}/schedule`, { token: mentorToken, body: { startTime, endTime: extendedEnd } });
  check('mentor can extend the window of a published test', extended.status === 200 && new Date(extended.payload?.endTime).toISOString() === extendedEnd, extended.payload);
  const movedStart = await request('POST', `/mentor/tests/${testId}/schedule`, {
    token: mentorToken,
    body: { startTime: new Date(Date.now() + 10 * 60 * 1000).toISOString(), endTime: extendedEnd },
  });
  check('the start of a running test cannot be moved (400)', movedStart.status === 400, movedStart.payload);
  const shortened = await request('POST', `/admin/tests/${testId}/schedule`, {
    token: adminToken,
    body: { startTime, endTime: new Date(Date.now() + 5 * 60 * 1000).toISOString() },
  });
  check('a running test cannot be shortened, even by an admin (400)', shortened.status === 400, shortened.payload);

  const reopened = await request('POST', `/mentor/tests/${testId}/reopen`, {
    token: mentorToken,
    body: {
      startTime: new Date(Date.now() + 60 * 1000).toISOString(),
      endTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      departmentIds: [departmentId],
      batchIds: [batchId],
    },
  });
  check('mentor can reopen a published test for a chosen audience', reopened.status === 200, reopened.payload);

  const outOfScope = await request('POST', `/mentor/tests/${testId}/reopen`, {
    token: mentorToken,
    body: {
      startTime: new Date(Date.now() + 60 * 1000).toISOString(),
      endTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      departmentIds: [outOfScopeDeptId],
      batchIds: [batchId],
    },
  });
  check('mentor cannot reopen outside the contract scope (403)', outOfScope.status === 403, outOfScope.payload);

  // Widen the window again so the student can take the test.
  const wideEnd = new Date(Date.now() + 120 * 60 * 1000).toISOString();
  await request('POST', `/mentor/tests/${testId}/schedule`, { token: mentorToken, body: { startTime, endTime: wideEnd } });

  // ═══ Student takes the mentored test ══════════════════════════════════
  const attempt = await request('POST', `/student/tests/${testId}/attempt`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
  });
  check('student in the audience can start the attempt', attempt.status === 200 && !!attempt.payload?.attemptId, attempt.payload);
  const attemptId = attempt.payload?.attemptId;

  const answerCoding = await request('POST', `/student/tests/${testId}/submit-question`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
    body: { questionId: codingQuestion.payload.id, language: 'javascript', code: 'console.log(42);' },
  });
  check('student can submit a coding answer', answerCoding.status === 200 && !!answerCoding.payload?.submissionId, answerCoding.payload);

  const answerSubjective = await request('POST', `/student/tests/${testId}/submit-question`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
    body: { questionId: subjectiveQuestion.payload.id, answer: 'I solved it by echoing the input.' },
  });
  check('student can submit a subjective answer', answerSubjective.status === 200 && !!answerSubjective.payload?.submissionId, answerSubjective.payload);

  const finalize = await request('POST', `/student/tests/${testId}/submit`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
  });
  check('student can submit the test', finalize.status === 200 && String(finalize.payload).includes('event: complete'), String(finalize.payload).slice(0, 300));

  const studentListAfter = await request('GET', '/student/tests', { token: studentToken });
  const submittedEntry = Array.isArray(studentListAfter.payload) ? studentListAfter.payload.find((t) => t.id === testId) : null;
  check('student list marks the test as submitted', submittedEntry?.status === 'SUBMITTED' && submittedEntry?.totalScore !== null, submittedEntry && { status: submittedEntry.status, totalScore: submittedEntry.totalScore });

  // ═══ Attempt details & downloads ══════════════════════════════════════
  const studentAttempt = await request('GET', `/student/tests/attempts/${attemptId}`, { token: studentToken });
  check('student can read their attempt details', studentAttempt.status === 200, studentAttempt.payload);
  const studentAttemptPdf = await request('GET', `/student/tests/attempts/${attemptId}/download`, { token: studentToken, raw: true });
  check('student can download their attempt as PDF', studentAttemptPdf.status === 200 && studentAttemptPdf.payload.bytes > 500 && String(studentAttemptPdf.payload.contentType).includes('pdf'), studentAttemptPdf.payload);

  const studentsList = await request('GET', `/admin/students?search=e2e-student-${stamp}`, { token: adminToken });
  const studentRecord = Array.isArray(studentsList.payload) ? studentsList.payload.find((s) => s.email === `e2e-student-${stamp}@example.com`) : null;
  check('admin can find the student', !!studentRecord?.id, studentsList.payload);
  const studentId = studentRecord?.id ?? null;

  const adminAttempt = await request('GET', `/admin/students/${studentId}/attempts/${attemptId}`, { token: adminToken });
  check('admin can read the student attempt', adminAttempt.status === 200, adminAttempt.payload);
  const adminAttemptPdf = await request('GET', `/admin/students/${studentId}/attempts/${attemptId}/download`, { token: adminToken, raw: true });
  check('admin can download the attempt as PDF', adminAttemptPdf.status === 200 && adminAttemptPdf.payload.bytes > 500, adminAttemptPdf.payload);

  const studentsCsv = await request('GET', `/admin/students/export?institutionId=${institutionId}`, { token: adminToken });
  check('admin can export students as CSV', studentsCsv.status === 200 && String(studentsCsv.contentType).includes('text/csv') && String(studentsCsv.payload).includes(`e2e-student-${stamp}@example.com`), String(studentsCsv.payload).slice(0, 200));

  const mentorStudents = await request('GET', '/mentor/students', { token: mentorToken });
  check('mentor sees the student in scope', Array.isArray(mentorStudents.payload) && mentorStudents.payload.some((s) => s.id === studentId), mentorStudents.payload);
  const mentorAttempts = await request('GET', `/mentor/students/${studentId}/attempts`, { token: mentorToken });
  check('mentor can list the student attempts', mentorAttempts.status === 200, mentorAttempts.payload);
  const mentorAttempt = await request('GET', `/mentor/students/${studentId}/attempts/${attemptId}`, { token: mentorToken });
  check('mentor can read the attempt', mentorAttempt.status === 200, mentorAttempt.payload);
  const mentorAttemptPdf = await request('GET', `/mentor/students/${studentId}/attempts/${attemptId}/download`, { token: mentorToken, raw: true });
  check('mentor can download the attempt as PDF', mentorAttemptPdf.status === 200 && mentorAttemptPdf.payload.bytes > 500, mentorAttemptPdf.payload);

  // ═══ Analysis / stats / spreadsheet downloads ═════════════════════════
  const stats = await request('GET', `/mentor/tests/${testId}/stats`, { token: mentorToken });
  check('mentor can load test stats (Analysis modal)', stats.status === 200 && stats.payload?.totalAttempted === 1, stats.payload);
  const mentorDownload = await request('GET', `/mentor/tests/${testId}/analysis?sort=desc`, { token: mentorToken, raw: true });
  check('mentor can download the analysis spreadsheet', mentorDownload.status === 200 && mentorDownload.payload.bytes > 1000 && String(mentorDownload.payload.contentType).includes('spreadsheetml'), mentorDownload.payload);
  const adminDownload = await request('GET', `/admin/tests/${testId}/analysis?sort=desc`, { token: adminToken, raw: true });
  check('admin analysis download still works', adminDownload.status === 200 && adminDownload.payload.bytes > 1000, adminDownload.payload);

  // ═══ Admin reopens a submitted attempt ════════════════════════════════
  const reopenAttempt = await request('POST', `/admin/students/reopen-attempt/${testId}`, {
    token: adminToken,
    body: {
      studentId,
      startTime: new Date(Date.now() + 60 * 1000).toISOString(),
      endTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    },
  });
  check('admin can reopen a submitted attempt', reopenAttempt.status === 200, reopenAttempt.payload);

  // ═══ Pool-based test ══════════════════════════════════════════════════
  const poolTest = await request('POST', '/mentor/tests', {
    token: mentorToken,
    body: {
      title: `E2E Pool Test ${stamp}`,
      institutionIds: [institutionId],
      departmentIds: [departmentId],
      batchIds: [batchId],
      questionSource: 'pool',
      selectedPoolIds: [poolId],
      questionsPerStudent: 1,
    },
  });
  must('mentor creates a pool-based test', poolTest.status === 201 && !!poolTest.payload?.id, poolTest.payload);
  const poolTestId = poolTest.payload.id;

  const poolSubmitted = await request('POST', `/mentor/tests/${poolTestId}/submit`, { token: mentorToken, body: { startTime, endTime } });
  check('mentor submits the pool test for review', poolSubmitted.status === 200 && poolSubmitted.payload?.status === 'PENDING_REVIEW', poolSubmitted.payload);
  const poolApproved = await request('POST', `/admin/tests/${poolTestId}/approve`, { token: adminToken, body: {} });
  check('admin approves the pool test', poolApproved.status === 200 && poolApproved.payload?.status === 'SCHEDULED', poolApproved.payload);

  const poolAttempt = await request('POST', `/student/tests/${poolTestId}/attempt`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
  });
  check('student starts the pool test and gets an assigned question', poolAttempt.status === 200 && poolAttempt.payload?.test?.questions?.length === 1, poolAttempt.payload);
  const assignedPoolQuestionId = poolAttempt.payload?.test?.questions?.[0]?.id;

  const poolAnswer = await request('POST', `/student/tests/${poolTestId}/submit-question`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
    body: { questionId: assignedPoolQuestionId, language: 'javascript', code: 'console.log(7);' },
  });
  check('student answers the assigned pool question', poolAnswer.status === 200, poolAnswer.payload);
  const poolFinalize = await request('POST', `/student/tests/${poolTestId}/submit`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
  });
  check('student submits the pool test', poolFinalize.status === 200 && String(poolFinalize.payload).includes('event: complete'), String(poolFinalize.payload).slice(0, 200));

  // ═══ Warnings / disqualification ═════════════════════════════════════
  const guardTest = await request('POST', '/mentor/tests', {
    token: mentorToken,
    body: { title: `E2E Guard Test ${stamp}`, institutionIds: [institutionId], departmentIds: [departmentId], batchIds: [batchId] },
  });
  must('mentor creates a security test', guardTest.status === 201 && !!guardTest.payload?.id, guardTest.payload);
  const guardTestId = guardTest.payload.id;
  const guardQuestion = await request('POST', `/mentor/tests/${guardTestId}/questions`, {
    token: mentorToken,
    body: { title: 'Guard', statement: 'Anything.', testCases: [{ input: '1', output: '1', isSample: true }] },
  });
  must('mentor adds a question to the security test', guardQuestion.status === 201 && !!guardQuestion.payload?.id, guardQuestion.payload);
  const guardSubmitted = await request('POST', `/mentor/tests/${guardTestId}/submit`, { token: mentorToken, body: { startTime, endTime, maxWarnings: 1 } });
  check('mentor submits the security test with maxWarnings=1', guardSubmitted.status === 200, guardSubmitted.payload);
  const guardApproved = await request('POST', `/admin/tests/${guardTestId}/approve`, { token: adminToken, body: {} });
  check('admin approves the security test', guardApproved.status === 200, guardApproved.payload);
  const guardAttempt = await request('POST', `/student/tests/${guardTestId}/attempt`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
  });
  check('student starts the security test', guardAttempt.status === 200, guardAttempt.payload);
  const warning = await request('POST', `/student/tests/${guardTestId}/warning`, {
    token: studentToken,
    headers: { 'X-Browser-Fingerprint': FINGERPRINT },
  });
  check('a warning disqualifies the student at the limit', warning.status === 200 && warning.payload?.disqualified === true && warning.payload?.warningCount === 1, warning.payload);
  const studentListAfterGuard = await request('GET', '/student/tests', { token: studentToken });
  const guardEntry = Array.isArray(studentListAfterGuard.payload) ? studentListAfterGuard.payload.find((t) => t.id === guardTestId) : null;
  check('student list shows the disqualified test', guardEntry?.status === 'DISQUALIFIED', guardEntry && { status: guardEntry.status });

  // ═══ Certificates ═════════════════════════════════════════════════════
  const cert = await request('POST', '/admin/certificates', { token: adminToken, body: { studentId, title: `E2E Certificate ${stamp}` } });
  must('admin issues a certificate', cert.status === 201 && !!cert.payload?.id, cert.payload);
  const certId = cert.payload.id;
  const certList = await request('GET', '/admin/certificates', { token: adminToken });
  check('certificate appears in the admin list', Array.isArray(certList.payload) && certList.payload.some((c) => c.id === certId));
  const certPdf = await request('GET', `/admin/certificates/${certId}/download`, { token: adminToken, raw: true });
  check('admin can download the certificate PDF', certPdf.status === 200 && certPdf.payload.bytes > 500 && String(certPdf.payload.contentType).includes('pdf'), certPdf.payload);
  const myCerts = await request('GET', '/student/certificates', { token: studentToken });
  check('student sees their certificate', Array.isArray(myCerts.payload) && myCerts.payload.some((c) => c.id === certId));
  const myCertPdf = await request('GET', `/student/certificates/${certId}/download`, { token: studentToken, raw: true });
  check('student can download their certificate PDF', myCertPdf.status === 200 && myCertPdf.payload.bytes > 500, myCertPdf.payload);
  const otherStudent = await request('POST', '/auth/signup/student', {
    body: { name: `E2E Other ${stamp}`, email: `e2e-other-${stamp}@example.com`, password: PASSWORD, institutionId, departmentId, batchId },
  });
  must('a second student can sign up', otherStudent.status === 201 && !!otherStudent.payload?.token, otherStudent.payload);
  const foreignCert = await request('GET', `/student/certificates/${certId}/download`, { token: otherStudent.payload.token, raw: true });
  check("a student cannot download another student's certificate (404)", foreignCert.status === 404, foreignCert.payload);
  const certRevoke = await request('DELETE', `/admin/certificates/${certId}`, { token: adminToken });
  check('admin revokes the certificate', certRevoke.status === 204, certRevoke.payload);
  const certAfterRevoke = await request('GET', `/admin/certificates/${certId}/download`, { token: adminToken, raw: true });
  check('revoked certificate can no longer be downloaded (410)', certAfterRevoke.status === 410, certAfterRevoke.payload);

  // ═══ Finance ══════════════════════════════════════════════════════════
  const financeSmart = await request('POST', '/org/smart-batches', {
    token: adminToken,
    body: { name: `E2E Finance Smart ${stamp}`, institutionId, departmentIds: [departmentId], batchIds: [batchId] },
  });
  must('admin creates a smart batch for finance', financeSmart.status === 201 && !!financeSmart.payload?.id, financeSmart.payload);

  const finance = await request('POST', '/admin/finance', {
    token: adminToken,
    body: { institutionId, departmentId, batchId, smartBatchId: financeSmart.payload.id, trainingType: 'E2E Training', amount: 25000, notes: 'E2E record' },
  });
  must('admin creates a finance record', finance.status === 201 && !!finance.payload?.id, finance.payload);
  check('finance record keeps its smart batch (departments + batches)', finance.payload?.smartBatchId === financeSmart.payload.id && finance.payload?.smartBatch?.departments?.length === 1 && finance.payload?.smartBatch?.batches?.length === 1, finance.payload?.smartBatch);
  const financeId = finance.payload.id;
  const financeList = await request('GET', `/admin/finance?institutionId=${institutionId}`, { token: adminToken });
  check('finance record appears in the list', Array.isArray(financeList.payload) && financeList.payload.some((f) => f.id === financeId));
  const financeUpdate = await request('PATCH', `/admin/finance/${financeId}`, { token: adminToken, body: { amount: 30000, trainingStatus: 'IN_PROGRESS' } });
  check('admin updates the finance record', financeUpdate.status === 200 && financeUpdate.payload?.amount === 30000, financeUpdate.payload);
  const financePaid = await request('POST', `/admin/finance/${financeId}/mark-paid`, { token: adminToken, body: {} });
  check('admin marks the record as paid', financePaid.status === 200 && financePaid.payload?.status === 'PAID', financePaid.payload);
  const financeDelete = await request('DELETE', `/admin/finance/${financeId}`, { token: adminToken });
  check('admin deletes the finance record', [200, 204].includes(financeDelete.status), financeDelete.payload);
  const financeSmartDelete = await request('DELETE', `/org/smart-batches/${financeSmart.payload.id}`, { token: adminToken });
  check('admin deletes the finance smart batch', financeSmartDelete.status === 204, financeSmartDelete.payload);

  // ═══ Bulk student upload + delete ═════════════════════════════════════
  const bulkEmail = `e2e-bulk-${stamp}@example.com`;
  const bulk = await request('POST', '/admin/students/bulk-upload', {
    token: adminToken,
    body: { students: [{ name: `E2E Bulk ${stamp}`, email: bulkEmail, password: PASSWORD, institution: INSTITUTION_NAME, department: DEPARTMENT_NAME, batch: BATCH_NAME }] },
  });
  check('admin bulk-uploads a student', bulk.status === 200 && bulk.payload?.success === 1, bulk.payload);

  // Each problem row is reported with its spreadsheet row number (header = row 1).
  const placement = { institution: INSTITUTION_NAME, department: DEPARTMENT_NAME, batch: BATCH_NAME };
  const mixedEmail = `e2e-bulk2-${stamp}@example.com`;
  const mixed = await request('POST', '/admin/students/bulk-upload', {
    token: adminToken,
    body: {
      students: [
        { name: 'Valid row', email: mixedEmail, password: PASSWORD, ...placement },
        { name: 'Duplicate in file', email: mixedEmail.toUpperCase(), password: PASSWORD, ...placement },
        { name: 'Existing account', email: bulkEmail, password: PASSWORD, ...placement },
        { name: 'Unknown institution', email: `e2e-bulk3-${stamp}@example.com`, password: PASSWORD, ...placement, institution: 'No such college' },
        { name: 'Bad email', email: 'not-an-email', password: PASSWORD, ...placement },
      ],
    },
  });
  const mixedRows = (mixed.payload?.errors ?? []).map((e) => e.row).join(',');
  check('bulk upload creates valid rows and reports the rest by row', mixed.status === 200 && mixed.payload?.success === 1 && mixedRows === '3,4,5,6', mixed.payload);
  const mixedList = await request('GET', `/admin/students?search=${mixedEmail}`, { token: adminToken });
  const mixedStudent = Array.isArray(mixedList.payload) ? mixedList.payload.find((st) => st.email === mixedEmail) : null;
  if (mixedStudent) await request('DELETE', `/admin/students/${mixedStudent.id}`, { token: adminToken });
  const bulkList = await request('GET', `/admin/students?search=${bulkEmail}`, { token: adminToken });
  const bulkStudent = Array.isArray(bulkList.payload) ? bulkList.payload.find((s) => s.email === bulkEmail) : null;
  check('bulk-uploaded student exists', !!bulkStudent?.id, bulkList.payload);
  const bulkDelete = await request('DELETE', `/admin/students/${bulkStudent?.id}`, { token: adminToken });
  check('admin deletes the student', bulkDelete.status === 200, bulkDelete.payload);

  // ═══ Mentor contract edit ═════════════════════════════════════════════
  if (mentorContractId) {
    const contractEdit = await request('PATCH', `/admin/mentors/${mentorId}/contract/${mentorContractId}`, {
      token: adminToken,
      body: { institutionId, departmentIds: [departmentId], batchIds: [batchId], contractStart, contractEnd },
    });
    check('admin edits the mentor contract', contractEdit.status === 200 && contractEdit.payload?.institutionId === institutionId, contractEdit.payload);
  } else {
    check('admin edits the mentor contract', false, 'no contract id');
  }

  // ═══ Teardown assertions ══════════════════════════════════════════════
  const mentorDeleteAll = await request('DELETE', '/mentor/tests', { token: mentorToken });
  check('mentor deletes all their tests', mentorDeleteAll.status === 200 && mentorDeleteAll.payload?.deleted >= 3, mentorDeleteAll.payload);
  mentorTestsDeleted = true;

  const contractEnded = await request('POST', `/admin/mentors/${mentorId}/contract/${mentorContractId}/end`, { token: adminToken, body: {} });
  check('admin ends the mentor contract', contractEnded.status === 200 && contractEnded.payload?.ongoing === false, contractEnded.payload);

  const secondMentorDelete = await request('DELETE', `/admin/mentors/${secondMentorId}`, { token: adminToken });
  check('admin deletes the second mentor', secondMentorDelete.status === 200, secondMentorDelete.payload);
  secondMentorId = null;

  const secondAdminDelete = await request('DELETE', `/admin/admins/${secondAdminUserId}`, { token: adminToken });
  check('admin deletes the second admin', secondAdminDelete.status === 204, secondAdminDelete.payload);
  secondAdminUserId = null;

  const deletedPoolId = poolId;
  const poolDelete = await request('DELETE', `/admin/pools/${poolId}`, { token: adminToken });
  check('admin deletes the pool', poolDelete.status === 204, poolDelete.payload);
  poolId = null;

  const poolGone = await request('GET', '/admin/pools', { token: adminToken });
  check('deleted pool no longer listed', Array.isArray(poolGone.payload) && !poolGone.payload.some((p) => p.id === deletedPoolId));
} catch (err) {
  failure = err;
  console.error(`\nStopped: ${err.message}`);
} finally {
  await cleanup();
}

const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0 || failure) process.exitCode = 1;
