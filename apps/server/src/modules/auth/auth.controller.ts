import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  minutes,
  SkipThrottle,
  Throttle,
  ThrottlerGuard,
} from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { Env } from '../../config/env';
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from './auth.schemas';
import { AuthService, type AuthResponse, type SignedIn } from './auth.service';
import { Public } from '../../common/decorators/public.decorator';
import {
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
} from './utils/refresh-cookie';

// Mark each route @Public(), not the class: new routes stay protected.
@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: minutes(10) } })
  @Post('register')
  @Header('Cache-Control', 'no-store')
  async register(
    @Body({ schema: registerSchema }) input: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.register(input));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: minutes(1) } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body({ schema: loginSchema }) input: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.login(input));
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: minutes(1) } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    try {
      return this.respond(res, await this.auth.refresh(readRefreshCookie(req)));
    } catch (error) {
      // After any other failure the token may still be good.
      if (error instanceof UnauthorizedException) {
        clearRefreshCookie(res, this.secureCookie());
      }
      throw error;
    }
  }

  @Public()
  @SkipThrottle()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    // Revoke first, so that a failure leaves the cookie for a retry.
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res, this.secureCookie());
  }

  private respond(res: Response, { body, refresh }: SignedIn): AuthResponse {
    setRefreshCookie(res, refresh, this.secureCookie());
    return body;
  }

  private secureCookie(): boolean {
    const env = this.config.get('NODE_ENV', { infer: true });
    // Any other environment gets a Secure cookie.
    return env !== 'development' && env !== 'test';
  }
}
