import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Matches } from 'class-validator';

import { ENV, type Env } from '../config/env';
import { FaucetService } from './faucet.service';

class FaucetRequestDto {
  @ApiProperty({ example: 'GDQ3KGAULUTGZRSOSXE4QKDAZX55X3UN6BGSZDUZANYFWS4FGHVMCQKR' })
  @Matches(/^G[A-Z2-7]{55}$/, { message: 'address must be a Stellar public key (G...)' })
  address!: string;
}

class FaucetResultDto {
  @ApiProperty() txHash!: string;
  @ApiProperty({ example: '1000' }) amount!: string;
  @ApiProperty({ example: 'TUSDC:GB2C...' }) asset!: string;
}

class FaucetInfoDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ example: 'TUSDC' }) assetCode!: string;
  @ApiProperty({ nullable: true, type: String }) issuer!: string | null;
  @ApiProperty({ nullable: true, type: String }) contractId!: string | null;
  @ApiProperty() amount!: string;
}

@ApiTags('faucet')
@Controller('faucet')
export class FaucetController {
  constructor(
    private readonly faucet: FaucetService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Test token faucet settings' })
  @ApiOkResponse({ type: FaucetInfoDto })
  info(): FaucetInfoDto {
    return {
      enabled: this.faucet.enabled,
      assetCode: this.env.TUSDC_ASSET_CODE,
      issuer: this.faucet.issuerAddress,
      contractId: this.env.TUSDC_CONTRACT_ID ?? null,
      amount: String(this.env.FAUCET_AMOUNT),
    };
  }

  @Post('tusdc')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send test TUSDC to a testnet account that trusts the asset' })
  @ApiOkResponse({ type: FaucetResultDto })
  fund(@Body() body: FaucetRequestDto): Promise<FaucetResultDto> {
    return this.faucet.fund(body.address);
  }
}
