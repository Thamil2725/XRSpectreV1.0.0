import { createApp } from './app.js';
import { config } from './config/env.js';
import { prisma } from './config/prisma.js';

const SHUTDOWN_TIMEOUT_MS = 10000;

process.on('unhandledRejection', (reason) => {
  console.error('UNHANDLED REJECTION:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err);
  process.exit(1);
});

// Loud startup warnings for settings that are fine for development but
// wrong (or incomplete) for a real exam.
function warnAboutRiskySettings() {
  if (config.executionProvider === 'stub') {
    console.warn('⚠️  EXECUTION_PROVIDER=stub — Run/Submit are NOT actually executing code.');
    console.warn('   Every test case will report as passed. Set EXECUTION_PROVIDER to a real provider for production.');
  }
  if (config.isProduction && config.executionProvider === 'judge0' && !config.judge0Configured) {
    console.warn('⚠️  EXECUTION_PROVIDER=judge0 but JUDGE0_URL is not set — Run/Submit will fail until it is configured.');
  }
  if (config.isProduction && config.executionProvider === 'piston' && !config.pistonConfigured) {
    console.warn('⚠️  EXECUTION_PROVIDER=piston but PISTON_URL is not set — Run/Submit will fail until it is configured.');
  }
  if (config.ai.provider === 'stub') {
    console.warn('⚠️  AI_EVALUATION_PROVIDER=stub — every non-empty subjective answer receives full marks.');
  }
}

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`XRSpectre API listening on port ${config.port}`);
  console.log(config.staticDir ? `Serving frontend from ${config.staticDir}` : 'Frontend build not found — serving the API only.');
  warnAboutRiskySettings();
});

function shutdown(signal) {
  console.log(`\n${signal} received — shutting down gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
