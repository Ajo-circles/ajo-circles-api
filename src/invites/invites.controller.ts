import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentWallet, JwtAuthGuard } from '../auth/jwt.guard';
import { CircleIdPipe } from '../common/pipes';
import { CreateInviteDto, InviteDto, ResolvedInviteDto } from './invites.dto';
import { InvitesService } from './invites.service';

@ApiTags('invites')
@Controller()
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Post('circles/:id/invites')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create an invite link (circle admin or member)' })
  @ApiCreatedResponse({ type: InviteDto })
  create(
    @Param('id', CircleIdPipe) id: bigint,
    @CurrentWallet() wallet: string,
    @Body() body: CreateInviteDto,
  ): Promise<InviteDto> {
    return this.invites.create(id, wallet, body);
  }

  @Get('invites/:code')
  @ApiOperation({ summary: 'Resolve an invite link to its circle' })
  @ApiOkResponse({ type: ResolvedInviteDto })
  @ApiNotFoundResponse()
  @ApiGoneResponse({ description: 'Expired or used up' })
  resolve(@Param('code') code: string): Promise<ResolvedInviteDto> {
    return this.invites.resolve(code);
  }

  @Post('invites/:code/accept')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record that an invite was used to join' })
  @ApiOkResponse({ type: InviteDto })
  accept(@Param('code') code: string): Promise<InviteDto> {
    return this.invites.accept(code);
  }
}
