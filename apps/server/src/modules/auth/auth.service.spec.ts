import { Test } from '@nestjs/testing';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { UsersService } from '../users/users.service';
import { AccessTokenService } from './services/access-token.service';
import { AuthService } from './auth.service';
import { PasswordService } from './services/password.service';
import { SessionService } from './services/session.service';

describe('AuthService', () => {
  it('does the password work for an unknown email too', async () => {
    // Even a match must not sign anyone in when there is no user.
    const verify = jest.fn().mockResolvedValue(true);
    const createSession = jest.fn();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: {} },
        {
          provide: UsersService,
          useValue: { findByEmail: () => Promise.resolve(null) },
        },
        { provide: PasswordService, useValue: { verify } },
        { provide: SessionService, useValue: { create: createSession } },
        { provide: AccessTokenService, useValue: {} },
      ],
    }).compile();

    await expect(
      moduleRef
        .get(AuthService)
        .login({ email: 'unknown@example.com', password: 'some password' }),
    ).rejects.toMatchObject({ response: { code: 'INVALID_CREDENTIALS' } });

    // PasswordService spends the time of a real check when the hash is null.
    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify).toHaveBeenCalledWith(null, 'some password');
    expect(createSession).not.toHaveBeenCalled();
  });
});
