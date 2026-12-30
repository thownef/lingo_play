const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');

const SUFFIX = '_test';

function databaseName(url) {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/**
 * The same server and credentials, on the database named `<name>_test`.
 * Safe to apply twice: Jest may load its config more than once.
 */
function toTestDatabaseUrl(url) {
  const result = new URL(url);
  const name = databaseName(url);
  if (!name) {
    throw new Error('DATABASE_URL must name a database');
  }
  if (!name.endsWith(SUFFIX)) {
    result.pathname += SUFFIX;
  }
  return result.toString();
}

function globalSetup() {
  const url = process.env.DATABASE_URL;
  if (!url || !databaseName(url).endsWith(SUFFIX)) {
    throw new Error(
      `E2e tests need a DATABASE_URL whose database name ends with ${SUFFIX}`,
    );
  }

  try {
    execFileSync('prisma', ['migrate', 'deploy'], {
      cwd: resolve(__dirname, '../..'),
      env: process.env,
      stdio: 'pipe',
    });
  } catch (error) {
    // No output when the executable could not be started.
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    throw new Error(
      `prisma migrate deploy failed:\n${output || error.message}`,
      {
        cause: error,
      },
    );
  }
}

module.exports = globalSetup;
module.exports.toTestDatabaseUrl = toTestDatabaseUrl;
