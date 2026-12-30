import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import type { Env } from '../../../config/env';

const ALGORITHM = 'HS256';
const ISSUER = 'lingo-play';
const LIFETIME_SECONDS = 15 * 60;

const claimsSchema = z.object({ sub: z.uuid(), sid: z.uuid() });

@Injectable()
export class AccessTokenService {
  private readonly secret: string;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('JWT_ACCESS_SECRET', { infer: true });
  }

  sign({ userId, sessionId }: AuthUser): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, sid: sessionId },
      {
        secret: this.secret,
        algorithm: ALGORITHM,
        issuer: ISSUER,
        expiresIn: LIFETIME_SECONDS,
      },
    );
  }

  async verify(token: string): Promise<AuthUser | null> {
    try {
      const claims = claimsSchema.parse(
        await this.jwt.verifyAsync<object>(token, {
          secret: this.secret,
          algorithms: [ALGORITHM],
          issuer: ISSUER,
        }),
      );
      return { userId: claims.sub, sessionId: claims.sid };
    } catch {
      return null;
    }
  }
}
