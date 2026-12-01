import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, MaxLength, ValidateIf } from 'class-validator';

export class CircleReliabilityDto {
  @ApiProperty({ example: '1' }) circleId!: string;
  @ApiProperty({ nullable: true, type: String }) name!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty() settledRounds!: number;
  @ApiProperty() onTime!: number;
  @ApiProperty() late!: number;
  @ApiProperty() missed!: number;
}

export class ReliabilityDto {
  @ApiProperty() address!: string;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'On-time rate 0-100; null with no history.',
  })
  score!: number | null;
  @ApiProperty({ enum: ['new', 'excellent', 'good', 'fair', 'poor'] }) grade!: string;
  @ApiProperty() settledRounds!: number;
  @ApiProperty() onTime!: number;
  @ApiProperty() late!: number;
  @ApiProperty() missed!: number;
  @ApiProperty() circlesJoined!: number;
  @ApiProperty() payoutsReceived!: number;
  @ApiProperty({ type: [CircleReliabilityDto] }) circles!: CircleReliabilityDto[];
}

export class MeDto {
  @ApiProperty() address!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty() remindersEnabled!: boolean;
}

export class UpdateMeDto {
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'ada@example.com',
    description: 'null removes the email.',
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  remindersEnabled?: boolean;
}
