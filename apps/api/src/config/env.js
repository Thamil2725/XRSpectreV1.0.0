// Central, validated configuration. Every environment variable the API
// reads is parsed here once, so the rest of the code never touches
// process.env directly and misconfiguration fails fast at startup.
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXECUTION_PROVIDERS = ['piston', 'judge0', 'docker', 'onlinecompiler', 'stub'];
const AI_PROVIDERS = ['stub', 'openai-compatible'];
const DEFAULT_JWT_SECRET = 'change-this-to-a-long-random-string';
const MIN_JWT_SECRET_LENGTH = 32;

const isProduction = process.env.NODE_ENV === 'production';

function string(name, fallback = '') {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

function required(name) {
  const value = string(name);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function bool(name, fallback) {
  const raw = string(name);
  if (!raw) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

function positiveInt(name, fallback) {
  const raw = string(name);
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer (got "${raw}").`);
  }
  return value;
}

function oneOf(name, allowed, fallback) {
  const value = string(name, fallback);
  if (!allowed.includes(value)) {
    throw new Error(`Invalid ${name} "${value}". Must be one of: ${allowed.join(', ')}`);
  }
  return value;
}

function list(name, fallback) {
  return string(name, fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

// Express "trust proxy" setting. Render (and most PaaS hosts) put exactly
// one reverse proxy in front of the app, so the default is 1 hop. This
// decides which address `req.ip` reports, so it must match the real
// deployment: trusting too many hops lets clients spoof their IP.
function trustProxy() {
  const raw = string('TRUST_PROXY');
  if (!raw) return 1;
  if (raw === 'false') return false;
  if (raw === 'true') {
    throw new Error('TRUST_PROXY=true trusts every proxy hop and lets clients spoof their IP. Use the number of proxies in front of the app (e.g. 1).');
  }
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw; // e.g. "loopback" or a comma-separated subnet list
}

required('DATABASE_URL');

const jwtSecret = required('JWT_SECRET');
if (jwtSecret === DEFAULT_JWT_SECRET || jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
  throw new Error(`JWT_SECRET is too short or still set to the default value. Generate a strong random secret (at least ${MIN_JWT_SECRET_LENGTH} characters).`);
}

const executionProvider = oneOf('EXECUTION_PROVIDER', EXECUTION_PROVIDERS, 'piston');

// The stub provider reports EVERY test case as passed. Running it in
// production silently gives every student full marks, so it has to be
// opted into explicitly.
if (isProduction && executionProvider === 'stub' && !bool('ALLOW_STUB_EXECUTION', false)) {
  throw new Error('EXECUTION_PROVIDER=stub marks every submission as passed and is disabled in production. Configure judge0/piston, or set ALLOW_STUB_EXECUTION=true for a demo deployment.');
}

// Location of the built frontend (vite `dist`). When it exists the API
// also serves the single-page app, so frontend + backend deploy as one
// Render web service on a single origin.
const here = dirname(fileURLToPath(import.meta.url));
const defaultStaticDir = resolve(here, '../../../web/dist');
const staticDir = process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : defaultStaticDir;

export const config = Object.freeze({
  isProduction,
  port: positiveInt('PORT', 4000),
  jwtSecret,
  jwtExpiresIn: '12h',
  trustProxy: trustProxy(),
  // Only needed when the frontend is served from another origin (e.g. the
  // Vite dev server). Empty in production = same-origin only, no CORS.
  clientOrigin: list('CLIENT_ORIGIN', isProduction ? '' : 'http://localhost:5173,http://localhost:5174,http://localhost:5175'),
  staticDir: existsSync(resolve(staticDir, 'index.html')) ? staticDir : null,

  executionProvider,
  pistonUrl: string('PISTON_URL', 'http://localhost:2000'),
  pistonApiKey: string('PISTON_API_KEY'),
  // Must not exceed the Piston server's own PISTON_RUN_TIMEOUT (default 3 s).
  pistonMaxRunTimeoutMs: positiveInt('PISTON_MAX_RUN_TIMEOUT_MS', 3000),
  judge0Url: string('JUDGE0_URL', 'http://localhost:2358').replace(/\/+$/, ''),
  judge0Configured: Boolean(string('JUDGE0_URL')),
  pistonConfigured: Boolean(string('PISTON_URL')),
  judge0AuthToken: string('JUDGE0_AUTH_TOKEN'),
  judge0RapidApiKey: string('JUDGE0_RAPIDAPI_KEY'),
  judge0RapidApiHost: string('JUDGE0_RAPIDAPI_HOST'),
  dockerSandboxImage: string('DOCKER_SANDBOX_IMAGE', 'xrspectre-sandbox'),
  // OnlineCompiler.io hosted execution. Without a key the service falls
  // back to its guest endpoint (20 runs/hour/IP) — set a free API key
  // (100k runs/month) for real exams.
  onlineCompilerUrl: string('ONLINE_COMPILER_URL', 'https://api.onlinecompiler.io').replace(/\/+$/, ''),
  onlineCompilerApiKey: string('ONLINE_COMPILER_API_KEY'),
  onlineCompilerConfigured: Boolean(string('ONLINE_COMPILER_API_KEY')),

  // Anti-cheat: lock an attempt to the network it was started from.
  // Students behind carrier-grade NAT or dual-stack IPv4/IPv6 can change
  // IP mid-test, so this can be disabled per deployment.
  enforceAttemptIpLock: bool('ENFORCE_ATTEMPT_IP_LOCK', true),

  // Subjective-answer grading (see services/aiEvaluationService.js).
  ai: Object.freeze({
    provider: oneOf('AI_EVALUATION_PROVIDER', AI_PROVIDERS, 'stub'),
    apiKey: string('AI_API_KEY'),
    endpoint: string('AI_ENDPOINT', 'https://api.openai.com/v1/chat/completions'),
    model: string('AI_MODEL', 'gpt-4o-mini'),
    timeoutMs: positiveInt('AI_TIMEOUT_MS', 60000),
  }),

  // Access log lines for every API request (method, path, status, time).
  logRequests: bool('LOG_REQUESTS', isProduction),
});
