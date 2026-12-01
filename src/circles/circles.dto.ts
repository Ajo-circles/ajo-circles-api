import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const CIRCLE_STATUSES = ['OPEN', 'ACTIVE', 'COMPLETED', 'CLOSED'] as const;
export type CircleStatusName = (typeof CIRCLE_STATUSES)[number];

const ADDRESS = /^[GC][A-Z2-7]{55}$/;
const AMOUNT_DOC = 'Token base units as a decimal string (7 decimals for USDC/TUSDC).';

export class ListCirclesQueryDto {
  @ApiPropertyOptional({ enum: CIRCLE_STATUSES })
  @IsOptional()
  @IsIn(CIRCLE_STATUSES)
  status?: CircleStatusName;

  @ApiPropertyOptional({ description: 'Only circles this address belongs to.' })
  @IsOptional()
  @Matches(ADDRESS)
  member?: string;

  @ApiPropertyOptional({ description: 'Only circles created by this address.' })
  @IsOptional()
  @Matches(ADDRESS)
  admin?: string;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;
}

export class UpdateMetadataDto {
  @ApiProperty({ example: 'Balogun Market Traders', maxLength: 60 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @ApiPropertyOptional({ example: 'Weekly ajo for stall owners on row C.', maxLength: 280 })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;
}

export class ContributionDto {
  @ApiProperty() member!: string;
  @ApiProperty({ description: AMOUNT_DOC }) amount!: string;
  @ApiProperty() onTime!: boolean;
  @ApiProperty() txHash!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class DefaultDto {
  @ApiProperty() member!: string;
  @ApiProperty({ description: 'Amount taken from collateral.' }) covered!: string;
  @ApiProperty({ description: 'Amount collateral could not cover.' }) shortfall!: string;
  @ApiProperty() txHash!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class RoundDto {
  @ApiProperty() index!: number;
  @ApiProperty() recipient!: string;
  @ApiProperty({ format: 'date-time' }) deadline!: string;
  @ApiProperty() paidOut!: boolean;
  @ApiProperty({ nullable: true, type: String }) amountPaid!: string | null;
  @ApiProperty({ nullable: true, type: String }) shortfall!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) paidOutAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) payoutTxHash!: string | null;
  @ApiProperty({ type: [ContributionDto] }) contributions!: ContributionDto[];
  @ApiProperty({ type: [DefaultDto] }) defaults!: DefaultDto[];
}

export class MemberDto {
  @ApiProperty() address!: string;
  @ApiProperty() joinIndex!: number;
  @ApiProperty({ nullable: true, type: Number }) payoutRound!: number | null;
  @ApiProperty() collateralLocked!: string;
  @ApiProperty() collateralRemaining!: string;
  @ApiProperty() defaulted!: boolean;
  @ApiProperty() receivedPayout!: boolean;
  @ApiProperty({ format: 'date-time' }) joinedAt!: string;
}

export class CircleSummaryDto {
  @ApiProperty({ description: 'On-chain circle id (u64) as a string.', example: '1' }) id!: string;
  @ApiProperty() contractId!: string;
  @ApiProperty({ nullable: true, type: String }) name!: string | null;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() admin!: string;
  @ApiProperty({ description: 'Token contract (SAC) address.' }) token!: string;
  @ApiProperty({ description: AMOUNT_DOC }) contributionAmount!: string;
  @ApiProperty({ description: AMOUNT_DOC }) collateralAmount!: string;
  @ApiProperty() periodSecs!: number;
  @ApiProperty() maxMembers!: number;
  @ApiProperty() memberCount!: number;
  @ApiProperty({ enum: ['JOIN_ORDER', 'SHUFFLED'] }) payoutOrder!: string;
  @ApiProperty({ enum: CIRCLE_STATUSES }) status!: string;
  @ApiProperty() currentRound!: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) nextDeadline!: string | null;
  @ApiProperty({ nullable: true, type: String }) nextRecipient!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) startedAt!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) closedAt!: string | null;
}

export class CircleDetailDto extends CircleSummaryDto {
  @ApiProperty({ type: [MemberDto] }) members!: MemberDto[];
  @ApiProperty({ type: [RoundDto] }) rounds!: RoundDto[];
}

export class CircleListDto {
  @ApiProperty({ type: [CircleSummaryDto] }) items!: CircleSummaryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() offset!: number;
}

export class MetadataDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
}
