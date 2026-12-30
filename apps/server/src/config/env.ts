import { z } from 'zod';

const envSchema = z.object({
  // No default, so that a server never runs as development by mistake.
  NODE_ENV: z.enum(['development', 'test', 'production']),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  JWT_ACCESS_SECRET: z.string().min(32),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    // Names only: Zod messages can quote secrets.
    const names = new Set(
      result.error.issues.map((issue) => issue.path.join('.')),
    );
    throw new Error(`Invalid environment variables: ${[...names].join(', ')}`);
  }

  return result.data;
}
