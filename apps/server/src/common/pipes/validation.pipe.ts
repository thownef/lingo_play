import {
  BadRequestException,
  StandardSchemaValidationPipe,
  type StandardSchemaValidationPipeOptions,
} from '@nestjs/common';

type Issue = Parameters<
  NonNullable<StandardSchemaValidationPipeOptions['exceptionFactory']>
>[0][number];

export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) =>
      new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: issues.map(toDetail),
      }),
  });
}

function toDetail(issue: Issue): { path: string; message: string } {
  const path = (issue.path ?? [])
    .map((segment) =>
      String(typeof segment === 'object' ? segment.key : segment),
    )
    .join('.');
  // Zod's message quotes the field names that were sent.
  const namesInput = 'code' in issue && issue.code === 'unrecognized_keys';

  return { path, message: namesInput ? 'Unrecognized field' : issue.message };
}
