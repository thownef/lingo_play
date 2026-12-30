import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma, Session } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

export type IssuedToken = { token: string; expiresAt: Date };
export type NewSession = { sessionId: string; refresh: IssuedToken };
export type RotateResult =
  | { ok: true; userId: string; sessionId: string; refresh: IssuedToken }
  | { ok: false };

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_LIFETIME_MS = 90 * DAY_MS;
const REFRESH_TOKEN_LIFETIME_MS = 30 * DAY_MS;
const ENDED_SESSION_RETENTION_MS = 30 * DAY_MS;
/** The previous token still works this long, for two tabs or a lost answer. */
const REUSE_GRACE_MS = 10_000;

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Also deletes sessions of the user that ended long ago. */
  async create(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<NewSession> {
    if (!tx) {
      return this.prisma.$transaction((own) => this.create(userId, own));
    }

    const now = new Date();
    const endedBefore = after(now, -ENDED_SESSION_RETENTION_MS);

    await tx.session.deleteMany({
      where: {
        userId,
        OR: [
          { expiresAt: { lt: endedBefore } },
          { revokedAt: { lt: endedBefore } },
        ],
      },
    });
    const session = await tx.session.create({
      data: {
        userId,
        expiresAt: after(now, SESSION_LIFETIME_MS),
        generation: 1,
        rotatedAt: now,
        createdAt: now,
      },
    });

    return {
      sessionId: session.id,
      refresh: await this.issueToken(tx, session, now),
    };
  }

  /** Reusing an old token means theft and revokes the session. */
  async rotate(token: string): Promise<RotateResult> {
    const result = await this.prisma.$transaction(
      (tx) => this.rotateIn(tx, token),
      // Must see what a concurrent request committed while this one waited.
      { isolationLevel: 'ReadCommitted' },
    );

    // Log only after the revocation is committed.
    if (!result.ok && result.reused) {
      const { id, userId } = result.reused;
      this.logger.warn(
        `Refresh token reused, session revoked: user=${userId} session=${id}`,
      );
    }
    return result;
  }

  async revokeByToken(token: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: {
        tokens: { some: { tokenHash: hashToken(token) } },
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  /** Returns a refusal: throwing would roll back the revocation. */
  private async rotateIn(
    tx: Prisma.TransactionClient,
    token: string,
  ): Promise<RotateResult & { reused?: Session }> {
    const stored = await tx.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { session: true },
    });
    const readAt = new Date();
    if (
      !stored ||
      stored.expiresAt <= readAt ||
      stored.session.expiresAt <= readAt ||
      stored.session.revokedAt
    ) {
      return { ok: false };
    }
    const { sessionId, generation } = stored;

    // Only one of several concurrent requests can match this generation.
    const { count } = await tx.session.updateMany({
      where: { id: sessionId, generation, revokedAt: null },
      data: { generation: generation + 1, rotatedAt: readAt },
    });
    // Read again: the update may have waited for another request.
    const session = await tx.session.findUnique({ where: { id: sessionId } });
    if (!session || session.revokedAt) {
      return { ok: false };
    }

    const now = new Date();
    const mayRotate =
      count === 1 ||
      (generation === session.generation - 1 &&
        now.getTime() - session.rotatedAt.getTime() <= REUSE_GRACE_MS);
    if (mayRotate) {
      return {
        ok: true,
        userId: session.userId,
        sessionId,
        refresh: await this.issueToken(tx, session, now),
      };
    }

    const revoked = await tx.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: now },
    });
    // Zero if another request revoked it first.
    return revoked.count === 1 ? { ok: false, reused: session } : { ok: false };
  }

  private async issueToken(
    tx: Prisma.TransactionClient,
    session: Session,
    now: Date,
  ): Promise<IssuedToken> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      Math.min(
        after(now, REFRESH_TOKEN_LIFETIME_MS).getTime(),
        session.expiresAt.getTime(),
      ),
    );
    await tx.refreshToken.create({
      data: {
        sessionId: session.id,
        tokenHash: hashToken(token),
        expiresAt,
        generation: session.generation,
        createdAt: now,
      },
    });
    return { token, expiresAt };
  }
}

/** A fast hash is enough for 256 random bits. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function after(date: Date, ms: number): Date {
  return new Date(date.getTime() + ms);
}
