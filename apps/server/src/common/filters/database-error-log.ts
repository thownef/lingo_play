import { inspect } from 'node:util';

type DriverCause = {
  kind?: unknown;
  originalCode?: unknown;
  constraint?: { index?: unknown; fields?: unknown };
};

type DatabaseError = Error & {
  code?: unknown;
  errorCode?: unknown;
  meta?: { modelName?: unknown; driverAdapterError?: { cause?: DriverCause } };
  cause?: DriverCause;
};

/** Prisma messages can quote submitted values: log only codes and names. */
export function describeDatabaseError(
  error: Error,
): { message: string; stack: string } | undefined {
  const isAdapterError = error.name === 'DriverAdapterError';
  if (!isAdapterError && !error.name.startsWith('PrismaClient')) {
    return undefined;
  }

  const { code, errorCode, meta, cause } = error as DatabaseError;
  const driver = isAdapterError ? cause : meta?.driverAdapterError?.cause;
  // For a NOT NULL violation the fields can hold values of the row.
  const fields =
    driver?.kind === 'NullConstraintViolation'
      ? undefined
      : driver?.constraint?.fields;
  const constraint = driver?.constraint?.index ?? fields;
  const details = Object.entries({
    code: code ?? errorCode,
    model: meta?.modelName,
    kind: driver?.kind,
    sqlstate: driver?.originalCode,
    constraint,
  })
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      return ` ${key}=${typeof value === 'string' ? value : inspect(value)}`;
    });

  return {
    message: error.name + details.join(''),
    // Nest only prints a second argument as a stack if a line precedes it.
    stack: [error.name, ...stackFrames(error)].join('\n'),
  };
}

function stackFrames({ stack = '', message }: Error): string[] {
  const start = stack.indexOf(message);
  // The message cannot be told from the frames, so log neither.
  if (start === -1) {
    return [];
  }
  return stack
    .slice(start + message.length)
    .split('\n')
    .filter((line) => line.startsWith('    at '));
}
