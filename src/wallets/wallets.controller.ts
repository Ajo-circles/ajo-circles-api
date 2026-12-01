import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentWallet, JwtAuthGuard } from '../auth/jwt.guard';
import { CircleListDto } from '../circles/circles.dto';
import { StellarAddressPipe } from '../common/pipes';
import { MeDto, ReliabilityDto, UpdateMeDto } from './wallets.dto';
import { WalletsService } from './wallets.service';

@ApiTags('wallets')
@Controller('wallets')
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @Get(':address/reliability')
  @ApiOperation({ summary: 'On-time contribution rate across all circles' })
  @ApiOkResponse({ type: ReliabilityDto })
  reliability(@Param('address', StellarAddressPipe) address: string): Promise<ReliabilityDto> {
    return this.wallets.reliability(address);
  }

  @Get(':address/circles')
  @ApiOperation({ summary: 'Circles this wallet belongs to' })
  @ApiOkResponse({ type: CircleListDto })
  circles(@Param('address', StellarAddressPipe) address: string): Promise<CircleListDto> {
    return this.wallets.circlesFor(address);
  }
}

@ApiTags('me')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me')
export class MeController {
  constructor(private readonly wallets: WalletsService) {}

  @Get()
  @ApiOperation({ summary: 'Settings for the signed-in wallet' })
  @ApiOkResponse({ type: MeDto })
  me(@CurrentWallet() wallet: string): Promise<MeDto> {
    return this.wallets.me(wallet);
  }

  @Patch()
  @ApiOperation({ summary: 'Update reminder email and preferences' })
  @ApiOkResponse({ type: MeDto })
  update(@CurrentWallet() wallet: string, @Body() body: UpdateMeDto): Promise<MeDto> {
    return this.wallets.updateMe(wallet, body);
  }
}
