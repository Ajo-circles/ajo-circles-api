import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class ChallengeQueryDto {
  @ApiProperty({ example: 'GDQ3KGAULUTGZRSOSXE4QKDAZX55X3UN6BGSZDUZANYFWS4FGHVMCQKR' })
  @Matches(/^G[A-Z2-7]{55}$/, { message: 'account must be a Stellar public key (G...)' })
  account!: string;
}

export class ChallengeDto {
  @ApiProperty({ description: 'Base64 XDR challenge transaction, signed by the server.' })
  transaction!: string;

  @ApiProperty({ example: 'Test SDF Network ; September 2015' })
  networkPassphrase!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}

export class VerifyDto {
  @ApiProperty({ description: 'The challenge transaction after the wallet has signed it.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10_000)
  transaction!: string;
}

export class SessionDto {
  @ApiProperty({ description: 'Bearer token for authenticated endpoints.' })
  token!: string;

  @ApiProperty()
  account!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;
}
