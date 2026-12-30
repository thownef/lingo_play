import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { User } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { toUserDto, type UserDto } from '../users/user.dto';
import { UsersService } from '../users/users.service';
import { AccessTokenService } from './services/access-token.service';
import type { LoginInput, RegisterInput } from './auth.schemas';
import { PasswordService } from './services/password.service';
import {
  SessionService,
  type IssuedToken,
  type NewSession,
} from './services/session.service';

export type AuthResponse = { accessToken: string; user: UserDto };

/** The refresh token must only leave in a cookie. */
export type SignedIn = { body: AuthResponse; refresh: IssuedToken };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly accessTokens: AccessTokenService,
  ) {}

  async register({ password, ...profile }: RegisterInput): Promise<SignedIn> {
    // Slow on purpose, so keep it out of the transaction.
    const passwordHash = await this.passwords.hash(password);
    const { user, session } = await this.prisma.$transaction(async (tx) => {
      const user = await this.users.create({ ...profile, passwordHash }, tx);
      return { user, session: await this.sessions.create(user.id, tx) };
    });
    return this.respond(user, session);
  }

  async login({ email, password }: LoginInput): Promise<SignedIn> {
    const user = await this.users.findByEmail(email);
    const matches = await this.passwords.verify(
      user?.passwordHash ?? null,
      password,
    );

    if (!user || !matches) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect email or password',
      });
    }
    return this.respond(user, await this.sessions.create(user.id));
  }

  async refresh(token: string | undefined): Promise<SignedIn> {
    const session =
      token === undefined
        ? ({ ok: false } as const)
        : await this.sessions.rotate(token);
    const user = session.ok
      ? await this.users.findById(session.userId)
      : undefined;

    if (!session.ok || !user) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid refresh token',
      });
    }
    return this.respond(user, session);
  }

  async logout(token: string | undefined): Promise<void> {
    if (token !== undefined) {
      await this.sessions.revokeByToken(token);
    }
  }

  private async respond(
    user: User,
    { sessionId, refresh }: NewSession,
  ): Promise<SignedIn> {
    const accessToken = await this.accessTokens.sign({
      userId: user.id,
      sessionId,
    });
    return { body: { accessToken, user: toUserDto(user) }, refresh };
  }
}
