const { existsSync } = require('node:fs');
const { resolve } = require('node:path');

const envFile = resolve(__dirname, '../../.env');

// Loaded here because Jest gives test files their own copy of process.env.
// Variables that are already set take precedence over the file.
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'],
};
