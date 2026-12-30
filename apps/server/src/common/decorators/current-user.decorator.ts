import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export type AuthUser = { userId: string; sessionId: string };

export type AuthenticatedRequest = Request & { user?: AuthUser };

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) {
      // Prisma ignores an undefined filter, which would match every user.
      throw new Error('@CurrentUser() was used on a @Public() route');
    }
    return user;
  },
);
