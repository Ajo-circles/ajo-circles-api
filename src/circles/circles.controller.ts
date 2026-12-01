import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentWallet, JwtAuthGuard } from '../auth/jwt.guard';
import { CircleIdPipe } from '../common/pipes';
import {
  CircleDetailDto,
  CircleListDto,
  ListCirclesQueryDto,
  MemberDto,
  MetadataDto,
  RoundDto,
  UpdateMetadataDto,
} from './circles.dto';
import { CirclesService } from './circles.service';

@ApiTags('circles')
@Controller('circles')
export class CirclesController {
  constructor(private readonly circles: CirclesService) {}

  @Get()
  @ApiOperation({ summary: 'List indexed circles' })
  @ApiOkResponse({ type: CircleListDto })
  list(@Query() query: ListCirclesQueryDto): Promise<CircleListDto> {
    return this.circles.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Circle with members, rounds, contributions and defaults' })
  @ApiOkResponse({ type: CircleDetailDto })
  @ApiNotFoundResponse()
  get(@Param('id', CircleIdPipe) id: bigint): Promise<CircleDetailDto> {
    return this.circles.get(id);
  }

  @Get(':id/rounds')
  @ApiOperation({ summary: 'Round timeline with who paid and who defaulted' })
  @ApiOkResponse({ type: [RoundDto] })
  rounds(@Param('id', CircleIdPipe) id: bigint): Promise<RoundDto[]> {
    return this.circles.rounds(id);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'Current members in join order' })
  @ApiOkResponse({ type: [MemberDto] })
  members(@Param('id', CircleIdPipe) id: bigint): Promise<MemberDto[]> {
    return this.circles.members(id);
  }

  @Patch(':id/metadata')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set the circle name and description (circle admin only)' })
  @ApiOkResponse({ type: MetadataDto })
  @ApiForbiddenResponse({ description: 'Caller is not the circle admin' })
  updateMetadata(
    @Param('id', CircleIdPipe) id: bigint,
    @CurrentWallet() wallet: string,
    @Body() body: UpdateMetadataDto,
  ): Promise<MetadataDto> {
    return this.circles.updateMetadata(id, wallet, body);
  }
}
