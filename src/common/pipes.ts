import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

import { isStellarAddress } from './serialize';

/** Validates a `G...` or `C...` path parameter. */
@Injectable()
export class StellarAddressPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isStellarAddress(value)) {
      throw new BadRequestException('Expected a Stellar address (G... or C...)');
    }
    return value;
  }
}

/** Parses an on-chain circle id (u64) from a path parameter. */
@Injectable()
export class CircleIdPipe implements PipeTransform<string, bigint> {
  transform(value: string): bigint {
    if (!/^\d{1,20}$/.test(value)) {
      throw new BadRequestException('Circle id must be a positive integer');
    }
    const id = BigInt(value);
    if (id < 1n || id > 18_446_744_073_709_551_615n) {
      throw new BadRequestException('Circle id out of range');
    }
    return id;
  }
}
