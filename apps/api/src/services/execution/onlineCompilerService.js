import axios from 'axios';
import { config } from '../../config/env.js';
import { gradeExecution } from '../grading/grading.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { mapWithConcurrency } from '../../lib/concurrency.js';

// OnlineCompiler.io hosted execution (https://onlinecompiler.io/docs/run-code).
// The sync endpoint blocks until the run finishes (30 s cap) and returns
// stdout/stderr/exit code in one response. Free plan: 100k runs/month,
// 60 runs/minute, 4 concurrent — a synchronous request that finds all slots
// busy gets 429 with Retry-After, so transient 429/503s are retried here.
// Without an API key it falls back to the guest endpoint (20 runs/hour per
// IP, 5 s limit): handy for smoke-testing, not for a live exam.
const onlineCompiler = axios.create({
  baseURL: config.onlineCompilerUrl,
  timeout: 35000,
  headers: config.onlineCompilerApiKey ? { Authorization: config.onlineCompilerApiKey } : {},
});

const RUN_PATH = config.onlineCompilerApiKey ? '/api/run-code-sync/' : '/api/guest/run-code/';
const GUEST = !config.onlineCompilerApiKey;
// Free-plan concurrent-runs cap; staying under it avoids most 429 bursts.
const MAX_CONCURRENT_RUNS = 4;
const MAX_RETRIES = 3;

const LANGUAGE_MAP = {
  javascript: 'nodejs-24',
  python: 'python-3.14',
  c: 'gcc-15',
  cpp: 'g++-15',
  java: 'openjdk-25',
};

function resolveCompiler(languageId) {
  const compiler = LANGUAGE_MAP[languageId];
  if (!compiler) {
    throw new HttpError(400, `Unsupported language: ${languageId}`);
  }
  return compiler;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function postRun(body) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { data } = await onlineCompiler.post(RUN_PATH, body);
      return data;
    } catch (err) {
      const status = err.response?.status;
      const retryAfter = Number(err.response?.headers?.['retry-after']);
      const retryable = status === 429 || status === 503;
      if (!retryable || !retryAfter || attempt > MAX_RETRIES) {
        // Infrastructure failure — must not be graded as a wrong answer.
        console.error('OnlineCompiler execution failed:', status ?? '', err.message);
        if (status === 400) {
          throw new HttpError(400, err.response?.data?.error || 'The code execution request was invalid.');
        }
        throw new HttpError(503, 'The code execution service is unavailable. Please try again in a moment.');
      }
      await sleep(Math.min(retryAfter * 1000, 10000));
    }
  }
}

/**
 * Executes source code against a single stdin input via OnlineCompiler.
 * Returns a normalized result: { stdout, stderr, exitCode, timedOut, stage }.
 */
async function executeOnce({ languageId, code, stdin = '', timeLimitSecs = 5, memoryLimitMB = 256 }) {
  const body = {
    compiler: resolveCompiler(languageId),
    code,
    // Guest runs cap input at 64 KB and the run at 5 s.
    input: GUEST ? String(stdin).slice(0, 64 * 1024) : stdin,
    time_limit: GUEST ? Math.min(Math.max(1, timeLimitSecs), 5) : Math.min(Math.max(1, timeLimitSecs), 30),
  };
  // Free/keyed runs clamp to the 512 MB sandbox cap (higher needs a paid plan).
  if (!GUEST) body.memory_limit = Math.min(Math.max(16, memoryLimitMB ?? 256), 512);

  const data = await postRun(body);
  return {
    stdout: data.output ?? '',
    stderr: data.error ?? '',
    exitCode: data.exit_code ?? (data.signal ? 1 : null),
    timedOut: data.exit_code === 124,
    stage: 'run',
  };
}

export async function executeCode(params) {
  return executeOnce({ timeLimitSecs: 5, memoryLimitMB: 256, ...params });
}

/**
 * Runs code against multiple test cases and reports pass/fail per case.
 * Used both for "Run" (sample tests) and "Submit" (internal tests).
 */
export async function runAgainstTestCases({ languageId, code, testCases, timeLimitSecs = 5, memoryLimitMB = 256 }) {
  const executions = await mapWithConcurrency(testCases, MAX_CONCURRENT_RUNS, (tc) => (
    executeOnce({ languageId, code, stdin: tc.input, timeLimitSecs, memoryLimitMB })
  ));
  return testCases.map((tc, i) => gradeExecution(tc, executions[i]));
}
