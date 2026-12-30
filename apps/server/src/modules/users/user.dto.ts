import type { User } from '../../generated/prisma/client';

export type UserDto = {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  createdAt: string;
};

/** Lists each field, so that a new column is never exposed by default. */
export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    createdAt: user.createdAt.toISOString(),
  };
}
