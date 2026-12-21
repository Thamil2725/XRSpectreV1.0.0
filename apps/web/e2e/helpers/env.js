import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// e2e/helpers -> web -> apps -> api
export const BACKEND_DIR = path.resolve(here, '../../../api');
export const STATE_FILE = path.resolve(here, '../.state.json');

function readBackendEnv() {
  const values = {};
  try {
    const raw = fs.readFileSync(path.join(BACKEND_DIR, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      values[match[1]] = value;
    }
  } catch {
    // No .env file: rely on the defaults / environment variables.
  }
  return values;
}

const backendEnv = readBackendEnv();

export const BACKEND_URL = (process.env.E2E_BACKEND_URL || 'http://localhost:4000').replace(/\/+$/, '');
export const FRONTEND_URL = (process.env.E2E_FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || backendEnv.ADMIN_EMAIL || 'admin@xrspectre.com';
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || backendEnv.ADMIN_PASSWORD || '';
