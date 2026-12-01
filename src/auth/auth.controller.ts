import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { ChallengeDto, ChallengeQueryDto, SessionDto, VerifyDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('auth')
@Controller('auth')
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('challenge')
  @ApiOperation({ summary: 'Get a SEP-10-style challenge transaction for a wallet to sign' })
  @ApiOkResponse({ type: ChallengeDto })
  challenge(@Query() query: ChallengeQueryDto): Promise<ChallengeDto> {
    return this.auth.createChallenge(query.account);
  }

  @Post('verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange a signed challenge for a JWT' })
  @ApiOkResponse({ type: SessionDto })
  @ApiUnauthorizedResponse({ description: 'Bad signature, expired or replayed challenge' })
  verify(@Body() body: VerifyDto): Promise<SessionDto> {
    return this.auth.verifyChallenge(body.transaction);
  }
}
