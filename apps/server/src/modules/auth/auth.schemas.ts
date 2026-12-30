import { z } from 'zod';

const PASSWORD_MAX_LENGTH = 128;

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

// Normalised before counting, as it is before hashing.
const passwordSchema = z.string().normalize('NFKC').max(PASSWORD_MAX_LENGTH);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema.min(6),
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(50)
    // PostgreSQL cannot store NUL.
    .regex(/^\P{Cc}*$/u, 'Invalid characters'),
  timezone: z.string().refine(isTimezoneName, 'Invalid timezone'),
});

export const loginSchema = z.object({
  email: emailSchema,
  // The minimum length may change for existing accounts.
  password: passwordSchema.min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/** Intl.supportedValuesOf omits names that browsers still report. */
function isTimezoneName(value: string): boolean {
  if (!/^[a-z]/i.test(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
