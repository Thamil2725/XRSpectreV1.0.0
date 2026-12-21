import crypto from 'node:crypto';

// Gives every request an id (echoed in X-Request-Id and in error logs, so
// a user-reported failure can be found in the logs) and optionally writes
// one access-log line per request. Only method, path, status and timing
// are logged: never bodies, query strings or headers, which may contain
// credentials or personal data.
export function requestContext({ log = false } = {}) {
  return (req, res, next) => {
    req.id = crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);

    if (log) {
      const started = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        console.log(`[${req.id}] ${req.method} ${req.path} ${res.statusCode} ${ms.toFixed(0)}ms`);
      });
    }
    next();
  };
}

// Every API query parameter is a plain string. Repeated keys
// (?id=a&id=b) or bracket syntax would otherwise reach Prisma as arrays
// or objects and either fail with a 500 or change the meaning of a filter.
export function requireStringQuery(req, res, next) {
  for (const value of Object.values(req.query)) {
    if (typeof value !== 'string') {
      return res.status(400).json({ error: 'Invalid query parameter.' });
    }
  }
  next();
}
