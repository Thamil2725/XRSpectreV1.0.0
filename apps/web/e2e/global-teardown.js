import { cleanupSeed } from './helpers/api.js';

export default async function globalTeardown() {
  await cleanupSeed();
  console.log('[e2e] cleaned up seeded data');
}
