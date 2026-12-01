import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

import { CircleSummaryDto } from '../circles/circles.dto';

export class CreateInviteDto {
  @ApiPropertyOptional({
    default: 168,
    minimum: 1,
    maximum: 720,
    description: 'Hours until the link expires.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  expiresInHours?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, description: 'Omit for unlimited uses.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxUses?: number;
}

export class InviteDto {
  @ApiProperty({ example: 'k3Jd9xQ2mP0a' }) code!: string;
  @ApiProperty({ example: 'http://localhost:3000/join/k3Jd9xQ2mP0a' }) url!: string;
  @ApiProperty({ example: '1' }) circleId!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ nullable: true, type: Number }) maxUses!: number | null;
  @ApiProperty() uses!: number;
}

export class ResolvedInviteDto extends InviteDto {
  @ApiProperty() createdBy!: string;
  @ApiProperty({
    type: CircleSummaryDto,
    nullable: true,
    description: 'Null until the indexer has seen the circle.',
  })
  circle!: CircleSummaryDto | null;
}
