import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

import type { JwtPayload } from './auth.service';

type AuthedRequest = Request & { wallet?: string };

/** Requires `Authorization: Bearer <jwt>` issued by `/auth/verify`. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Sign in with your wallet first');
    }
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(header.slice('Bearer '.length));
      request.wallet = payload.sub;
      return true;
    } catch {
      throw new UnauthorizedException('Session expired; sign in again');
    }
  }
}

/** The wallet address from the verified JWT. */
export const CurrentWallet = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<AuthedRequest>();
  if (!request.wallet) throw new UnauthorizedException();
  return request.wallet;
});
