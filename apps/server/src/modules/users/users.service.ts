import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';

export type NewUser = Pick<
  User,
  'email' | 'passwordHash' | 'displayName' | 'timezone'
>;

/** Expects normalised emails. */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    input: NewUser,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<User> {
    try {
      return await tx.user.create({ data: input });
    } catch (error) {
      if (isEmailTaken(error)) {
        throw new ConflictException({
          code: 'EMAIL_TAKEN',
          message: 'Email is already registered',
        });
      }
      throw error;
    }
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }
}

function isEmailTaken(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const meta = error.meta as
    | {
        driverAdapterError?: { cause?: { constraint?: { index?: unknown } } };
      }
    | undefined;

  return (
    meta?.driverAdapterError?.cause?.constraint?.index === 'users_email_key'
  );
}
