import { seedApp } from './helpers/api.js';

export default async function globalSetup() {
  const state = await seedApp();
  console.log(`[e2e] seeded organisation "${state.institutionName}"`);
}
