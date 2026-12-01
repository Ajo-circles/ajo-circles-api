import { scValToNative, type xdr } from '@stellar/stellar-sdk';

/**
 * Typed view of the events emitted by the circle contract. Topic 0 is the
 * snake_case event name, topic 1 the circle id; the body is a map of fields.
 */
export type CircleEvent =
  | {
      type: 'circle_created';
      circleId: bigint;
      admin: string;
      token: string;
      contributionAmount: bigint;
      periodSecs: bigint;
      maxMembers: number;
      collateralAmount: bigint;
      payoutOrder: number;
    }
  | { type: 'joined'; circleId: bigint; member: string; collateral: bigint; memberCount: number }
  | { type: 'exited'; circleId: bigint; member: string; refunded: bigint; memberCount: number }
  | {
      type: 'started';
      circleId: bigint;
      startedAt: bigint;
      firstDeadline: bigint;
      payoutQueue: string[];
    }
  | {
      type: 'contributed';
      circleId: bigint;
      round: number;
      member: string;
      amount: bigint;
      onTime: boolean;
    }
  | {
      type: 'defaulted';
      circleId: bigint;
      round: number;
      member: string;
      covered: bigint;
      shortfall: bigint;
    }
  | {
      type: 'paid_out';
      circleId: bigint;
      round: number;
      recipient: string;
      amount: bigint;
      shortfall: bigint;
      nextDeadline: bigint;
    }
  | { type: 'closed'; circleId: bigint; refunded: bigint; cancelled: boolean }
  | { type: 'upgraded'; wasmHash: string };

export type CircleEventType = CircleEvent['type'];

export class EventDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventDecodeError';
  }
}

class Fields {
  constructor(
    private readonly event: string,
    private readonly data: Record<string, unknown>,
  ) {}

  private get(key: string): unknown {
    if (!(key in this.data)) {
      throw new EventDecodeError(`${this.event}: missing field "${key}"`);
    }
    return this.data[key];
  }

  bigint(key: string): bigint {
    const v = this.get(key);
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number' && Number.isInteger(v)) return BigInt(v);
    throw new EventDecodeError(`${this.event}: "${key}" is not an integer`);
  }

  number(key: string): number {
    const v = this.get(key);
    if (typeof v === 'number' && Number.isInteger(v)) return v;
    if (typeof v === 'bigint' && v <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(v);
    throw new EventDecodeError(`${this.event}: "${key}" is not a u32`);
  }

  string(key: string): string {
    const v = this.get(key);
    if (typeof v === 'string') return v;
    throw new EventDecodeError(`${this.event}: "${key}" is not an address`);
  }

  bool(key: string): boolean {
    const v = this.get(key);
    if (typeof v === 'boolean') return v;
    throw new EventDecodeError(`${this.event}: "${key}" is not a bool`);
  }

  strings(key: string): string[] {
    const v = this.get(key);
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
    throw new EventDecodeError(`${this.event}: "${key}" is not a list of addresses`);
  }

  hex(key: string): string {
    const v = this.get(key);
    if (v instanceof Uint8Array) return Buffer.from(v).toString('hex');
    throw new EventDecodeError(`${this.event}: "${key}" is not bytes`);
  }
}

/**
 * Decodes a contract event. Returns `null` for events this indexer does not
 * know (for example from a newer contract version) and throws
 * `EventDecodeError` for known events with an unexpected shape.
 */
export function decodeEvent(topics: xdr.ScVal[], value: xdr.ScVal): CircleEvent | null {
  const [nameVal, idVal] = topics;
  if (!nameVal) return null;
  const name: unknown = scValToNative(nameVal);
  if (typeof name !== 'string') return null;

  const native: unknown = scValToNative(value);
  const data =
    native && typeof native === 'object' && !Array.isArray(native)
      ? (native as Record<string, unknown>)
      : {};
  const f = new Fields(name, data);
  const circleId = (): bigint => {
    const v: unknown = idVal ? scValToNative(idVal) : undefined;
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number') return BigInt(v);
    throw new EventDecodeError(`${name}: missing circle_id topic`);
  };

  switch (name) {
    case 'circle_created':
      return {
        type: name,
        circleId: circleId(),
        admin: f.string('admin'),
        token: f.string('token'),
        contributionAmount: f.bigint('contribution_amount'),
        periodSecs: f.bigint('period_secs'),
        maxMembers: f.number('max_members'),
        collateralAmount: f.bigint('collateral_amount'),
        payoutOrder: f.number('payout_order'),
      };
    case 'joined':
      return {
        type: name,
        circleId: circleId(),
        member: f.string('member'),
        collateral: f.bigint('collateral'),
        memberCount: f.number('member_count'),
      };
    case 'exited':
      return {
        type: name,
        circleId: circleId(),
        member: f.string('member'),
        refunded: f.bigint('refunded'),
        memberCount: f.number('member_count'),
      };
    case 'started':
      return {
        type: name,
        circleId: circleId(),
        startedAt: f.bigint('started_at'),
        firstDeadline: f.bigint('first_deadline'),
        payoutQueue: f.strings('payout_queue'),
      };
    case 'contributed':
      return {
        type: name,
        circleId: circleId(),
        round: f.number('round'),
        member: f.string('member'),
        amount: f.bigint('amount'),
        onTime: f.bool('on_time'),
      };
    case 'defaulted':
      return {
        type: name,
        circleId: circleId(),
        round: f.number('round'),
        member: f.string('member'),
        covered: f.bigint('covered'),
        shortfall: f.bigint('shortfall'),
      };
    case 'paid_out':
      return {
        type: name,
        circleId: circleId(),
        round: f.number('round'),
        recipient: f.string('recipient'),
        amount: f.bigint('amount'),
        shortfall: f.bigint('shortfall'),
        nextDeadline: f.bigint('next_deadline'),
      };
    case 'closed':
      return {
        type: name,
        circleId: circleId(),
        refunded: f.bigint('refunded'),
        cancelled: f.bool('cancelled'),
      };
    case 'upgraded':
      return { type: name, wasmHash: f.hex('wasm_hash') };
    default:
      return null;
  }
}
