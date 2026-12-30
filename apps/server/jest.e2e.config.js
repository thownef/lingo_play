const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { toTestDatabaseUrl } = require('./test/support/test-database');

const envFile = resolve(__dirname, '../../.env');

// Loaded here because Jest gives test files their own copy of process.env.
// Variables that are already set take precedence over the file.
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

// The tests write and delete rows, so they never get the development database.
// globalSetup reports a missing DATABASE_URL.
if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = toTestDatabaseUrl(process.env.DATABASE_URL);
}

// Never the developer's own secret.
process.env.JWT_ACCESS_SECRET = 'e2e-test-secret-of-at-least-32-characters';

/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'],
  globalSetup: '<rootDir>/test/support/test-database.js',
  // The files share one database.
  maxWorkers: 1,
};
