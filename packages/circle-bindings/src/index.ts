import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}





export interface Round {
  /**
 * Amount actually transferred to the recipient.
 */
amount_paid: i128;
  /**
 * Members who have paid this round, in payment order.
 */
contributed: Array<string>;
  /**
 * Contributions made at or before this timestamp count as on time.
 */
deadline: u64;
  index: u32;
  paid_out: boolean;
  recipient: string;
  /**
 * Missed contributions that collateral could not cover.
 */
shortfall: i128;
}


export interface Circle {
  admin: string;
  /**
 * Amount locked by each member on join; used to cover missed contributions.
 */
collateral_amount: i128;
  /**
 * Amount every member pays into each round, in token base units.
 */
contribution_amount: i128;
  created_at: u64;
  /**
 * Index of the round currently collecting contributions.
 */
current_round: u32;
  id: u64;
  max_members: u32;
  /**
 * Members in join order.
 */
members: Array<string>;
  payout_order: PayoutOrder;
  /**
 * Recipient of round `i` is `payout_queue[i]`. Empty until the circle starts.
 */
payout_queue: Array<string>;
  period_secs: u64;
  /**
 * Ledger timestamp of `start`; 0 while the circle is open.
 */
started_at: u64;
  status: CircleStatus;
  /**
 * SEP-41 token (normally a Stellar Asset Contract such as USDC).
 */
token: string;
}

/**
 * How the payout queue is decided when the circle starts.
 */
export enum PayoutOrder {
  JoinOrder = 0,
  Shuffled = 1,
}

/**
 * Lifecycle of a circle: Open -> Active -> Completed -> Closed, or Open -> Closed.
 */
export enum CircleStatus {
  Open = 0,
  Active = 1,
  Completed = 2,
  Closed = 3,
}


export interface MemberStatus {
  /**
 * Collateral still held for this member.
 */
collateral_remaining: i128;
  /**
 * Set the first time a missed contribution is covered from collateral.
 */
defaulted: boolean;
  late: u32;
  member: string;
  missed: u32;
  on_time: u32;
  /**
 * Round in which this member is paid. `None` until the circle starts.
 */
payout_round: Option<u32>;
  received_payout: boolean;
}

/**
 * Every failure the circle contract can return. Codes are stable: clients map
 * them to human-readable messages, so never renumber an existing variant.
 */
export const Errors = {
  /**
   * No circle exists with the given id.
   */
  1: {message:"CircleNotFound"},
  /**
   * `contribution_amount` must be greater than zero.
   */
  2: {message:"InvalidContribution"},
  /**
   * `collateral_amount` must not be negative.
   */
  3: {message:"InvalidCollateral"},
  /**
   * `period_secs` is outside the allowed range.
   */
  4: {message:"InvalidPeriod"},
  /**
   * `max_members` is outside the allowed range.
   */
  5: {message:"InvalidMaxMembers"},
  /**
   * The action requires the circle to be open for joining.
   */
  6: {message:"NotOpen"},
  /**
   * The action requires the circle to be running.
   */
  7: {message:"NotActive"},
  /**
   * The circle already has `max_members` members.
   */
  8: {message:"CircleFull"},
  /**
   * The address is already a member of this circle.
   */
  9: {message:"AlreadyMember"},
  /**
   * The address is not a member of this circle.
   */
  10: {message:"NotMember"},
  /**
   * The circle cannot start until every seat is taken.
   */
  11: {message:"NotFull"},
  /**
   * The member already contributed to the current round.
   */
  12: {message:"AlreadyContributed"},
  /**
   * Payout requires every member to have paid, or the deadline to have passed.
   */
  13: {message:"PayoutNotDue"},
  /**
   * The requested round has not started.
   */
  14: {message:"RoundNotFound"},
  /**
   * The caller is not allowed to perform this action.
   */
  15: {message:"Unauthorized"},
  /**
   * A running circle cannot be closed; finish the remaining rounds first.
   */
  16: {message:"CannotCloseActive"},
  /**
   * The circle was already closed and settled.
   */
  17: {message:"AlreadyClosed"},
  /**
   * An arithmetic operation overflowed.
   */
  18: {message:"Overflow"},
  /**
   * The contract instance is missing its protocol admin.
   */
  19: {message:"NotInitialized"}
}










export interface Client {
  /**
   * Construct and simulate a join transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Takes a seat and locks the collateral in the contract.
   */
  join: ({circle_id, member}: {circle_id: u64, member: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a admin transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  admin: (options?: MethodOptions) => Promise<AssembledTransaction<Result<string>>>

  /**
   * Construct and simulate a close transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Settles a circle and returns all remaining collateral.
   * - Open circles can be cancelled by the circle admin.
   * - Completed circles can be closed by the admin or any member.
   */
  close: ({circle_id, caller}: {circle_id: u64, caller: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a start transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Starts a full circle: fixes the payout queue and opens round 0.
   * Callable by the circle admin or any member.
   */
  start: ({circle_id, caller}: {circle_id: u64, caller: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a payout transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Pays the current round's recipient. Anyone can call it once every
   * member has paid or the deadline has passed. Members who have not paid
   * by then are covered from their collateral and flagged as defaulted.
   * Returns the amount transferred to the recipient.
   */
  payout: ({circle_id}: {circle_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a upgrade transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Replaces the contract code. Only the protocol admin can call this.
   */
  upgrade: ({new_wasm_hash}: {new_wasm_hash: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_round transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns a round that has started. Future rounds are not stored yet;
   * derive them from `payout_queue` and the schedule.
   */
  get_round: ({circle_id, round}: {circle_id: u64, round: u32}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Round>>>

  /**
   * Construct and simulate a contribute transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Pays this member's contribution for the current round. Contributions
   * after the deadline are accepted until `payout` runs, but count as late.
   */
  contribute: ({circle_id, member}: {circle_id: u64, member: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_circle transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_circle: ({circle_id}: {circle_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Circle>>>

  /**
   * Construct and simulate a circle_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Number of circles created so far. Ids run from 1 to `circle_count()`.
   */
  circle_count: (options?: MethodOptions) => Promise<AssembledTransaction<u64>>

  /**
   * Construct and simulate a create_circle transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Creates an open circle and returns its id. The admin does not join
   * automatically; call `join` to take a seat.
   */
  create_circle: ({admin, token, contribution_amount, period_secs, max_members, collateral_amount, payout_order_mode}: {admin: string, token: string, contribution_amount: i128, period_secs: u64, max_members: u32, collateral_amount: i128, payout_order_mode: PayoutOrder}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a exit_before_start transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Leaves an open circle and refunds the collateral.
   */
  exit_before_start: ({circle_id, member}: {circle_id: u64, member: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_member_status transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_member_status: ({circle_id, member}: {circle_id: u64, member: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<MemberStatus>>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {admin}: {admin: string},
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({admin}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAAAAADZUYWtlcyBhIHNlYXQgYW5kIGxvY2tzIHRoZSBjb2xsYXRlcmFsIGluIHRoZSBjb250cmFjdC4AAAAAAARqb2luAAAAAgAAAAAAAAAJY2lyY2xlX2lkAAAAAAAABgAAAAAAAAAGbWVtYmVyAAAAAAATAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAAAAAAAFYWRtaW4AAAAAAAAAAAAAAQAAA+kAAAATAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAKlTZXR0bGVzIGEgY2lyY2xlIGFuZCByZXR1cm5zIGFsbCByZW1haW5pbmcgY29sbGF0ZXJhbC4KLSBPcGVuIGNpcmNsZXMgY2FuIGJlIGNhbmNlbGxlZCBieSB0aGUgY2lyY2xlIGFkbWluLgotIENvbXBsZXRlZCBjaXJjbGVzIGNhbiBiZSBjbG9zZWQgYnkgdGhlIGFkbWluIG9yIGFueSBtZW1iZXIuAAAAAAAABWNsb3NlAAAAAAAAAgAAAAAAAAAJY2lyY2xlX2lkAAAAAAAABgAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAGtTdGFydHMgYSBmdWxsIGNpcmNsZTogZml4ZXMgdGhlIHBheW91dCBxdWV1ZSBhbmQgb3BlbnMgcm91bmQgMC4KQ2FsbGFibGUgYnkgdGhlIGNpcmNsZSBhZG1pbiBvciBhbnkgbWVtYmVyLgAAAAAFc3RhcnQAAAAAAAACAAAAAAAAAAljaXJjbGVfaWQAAAAAAAAGAAAAAAAAAAZjYWxsZXIAAAAAABMAAAABAAAD6QAAAAIAAAfQAAAABUVycm9yAAAA",
        "AAAAAAAAAPxQYXlzIHRoZSBjdXJyZW50IHJvdW5kJ3MgcmVjaXBpZW50LiBBbnlvbmUgY2FuIGNhbGwgaXQgb25jZSBldmVyeQptZW1iZXIgaGFzIHBhaWQgb3IgdGhlIGRlYWRsaW5lIGhhcyBwYXNzZWQuIE1lbWJlcnMgd2hvIGhhdmUgbm90IHBhaWQKYnkgdGhlbiBhcmUgY292ZXJlZCBmcm9tIHRoZWlyIGNvbGxhdGVyYWwgYW5kIGZsYWdnZWQgYXMgZGVmYXVsdGVkLgpSZXR1cm5zIHRoZSBhbW91bnQgdHJhbnNmZXJyZWQgdG8gdGhlIHJlY2lwaWVudC4AAAAGcGF5b3V0AAAAAAABAAAAAAAAAAljaXJjbGVfaWQAAAAAAAAGAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAEJSZXBsYWNlcyB0aGUgY29udHJhY3QgY29kZS4gT25seSB0aGUgcHJvdG9jb2wgYWRtaW4gY2FuIGNhbGwgdGhpcy4AAAAAAAd1cGdyYWRlAAAAAAEAAAAAAAAADW5ld193YXNtX2hhc2gAAAAAAAPuAAAAIAAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=",
        "AAAAAAAAAHVSZXR1cm5zIGEgcm91bmQgdGhhdCBoYXMgc3RhcnRlZC4gRnV0dXJlIHJvdW5kcyBhcmUgbm90IHN0b3JlZCB5ZXQ7CmRlcml2ZSB0aGVtIGZyb20gYHBheW91dF9xdWV1ZWAgYW5kIHRoZSBzY2hlZHVsZS4AAAAAAAAJZ2V0X3JvdW5kAAAAAAAAAgAAAAAAAAAJY2lyY2xlX2lkAAAAAAAABgAAAAAAAAAFcm91bmQAAAAAAAAEAAAAAQAAA+kAAAfQAAAABVJvdW5kAAAAAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAIxQYXlzIHRoaXMgbWVtYmVyJ3MgY29udHJpYnV0aW9uIGZvciB0aGUgY3VycmVudCByb3VuZC4gQ29udHJpYnV0aW9ucwphZnRlciB0aGUgZGVhZGxpbmUgYXJlIGFjY2VwdGVkIHVudGlsIGBwYXlvdXRgIHJ1bnMsIGJ1dCBjb3VudCBhcyBsYXRlLgAAAApjb250cmlidXRlAAAAAAACAAAAAAAAAAljaXJjbGVfaWQAAAAAAAAGAAAAAAAAAAZtZW1iZXIAAAAAABMAAAABAAAD6QAAAAIAAAfQAAAABUVycm9yAAAA",
        "AAAAAAAAAAAAAAAKZ2V0X2NpcmNsZQAAAAAAAQAAAAAAAAAJY2lyY2xlX2lkAAAAAAAABgAAAAEAAAPpAAAH0AAAAAZDaXJjbGUAAAAAB9AAAAAFRXJyb3IAAAA=",
        "AAAAAAAAAEVOdW1iZXIgb2YgY2lyY2xlcyBjcmVhdGVkIHNvIGZhci4gSWRzIHJ1biBmcm9tIDEgdG8gYGNpcmNsZV9jb3VudCgpYC4AAAAAAAAMY2lyY2xlX2NvdW50AAAAAAAAAAEAAAAG",
        "AAAAAAAAAHFTdG9yZXMgdGhlIHByb3RvY29sIGFkbWluLCB3aG8gY2FuIG9ubHkgdXBncmFkZSB0aGUgY29udHJhY3QgY29kZS4KQ2lyY2xlIGFkbWlucyBhcmUgc2VwYXJhdGUgYW5kIHNldCBwZXIgY2lyY2xlLgAAAAAAAA1fX2NvbnN0cnVjdG9yAAAAAAAAAQAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAA==",
        "AAAAAAAAAG1DcmVhdGVzIGFuIG9wZW4gY2lyY2xlIGFuZCByZXR1cm5zIGl0cyBpZC4gVGhlIGFkbWluIGRvZXMgbm90IGpvaW4KYXV0b21hdGljYWxseTsgY2FsbCBgam9pbmAgdG8gdGFrZSBhIHNlYXQuAAAAAAAADWNyZWF0ZV9jaXJjbGUAAAAAAAAHAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAABXRva2VuAAAAAAAAEwAAAAAAAAATY29udHJpYnV0aW9uX2Ftb3VudAAAAAALAAAAAAAAAAtwZXJpb2Rfc2VjcwAAAAAGAAAAAAAAAAttYXhfbWVtYmVycwAAAAAEAAAAAAAAABFjb2xsYXRlcmFsX2Ftb3VudAAAAAAAAAsAAAAAAAAAEXBheW91dF9vcmRlcl9tb2RlAAAAAAAH0AAAAAtQYXlvdXRPcmRlcgAAAAABAAAD6QAAAAYAAAfQAAAABUVycm9yAAAA",
        "AAAAAAAAADFMZWF2ZXMgYW4gb3BlbiBjaXJjbGUgYW5kIHJlZnVuZHMgdGhlIGNvbGxhdGVyYWwuAAAAAAAAEWV4aXRfYmVmb3JlX3N0YXJ0AAAAAAAAAgAAAAAAAAAJY2lyY2xlX2lkAAAAAAAABgAAAAAAAAAGbWVtYmVyAAAAAAATAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAAAAAAARZ2V0X21lbWJlcl9zdGF0dXMAAAAAAAACAAAAAAAAAAljaXJjbGVfaWQAAAAAAAAGAAAAAAAAAAZtZW1iZXIAAAAAABMAAAABAAAD6QAAB9AAAAAMTWVtYmVyU3RhdHVzAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAQAAAAAAAAAAAAAABVJvdW5kAAAAAAAABwAAAC1BbW91bnQgYWN0dWFsbHkgdHJhbnNmZXJyZWQgdG8gdGhlIHJlY2lwaWVudC4AAAAAAAALYW1vdW50X3BhaWQAAAAACwAAADNNZW1iZXJzIHdobyBoYXZlIHBhaWQgdGhpcyByb3VuZCwgaW4gcGF5bWVudCBvcmRlci4AAAAAC2NvbnRyaWJ1dGVkAAAAA+oAAAATAAAAQENvbnRyaWJ1dGlvbnMgbWFkZSBhdCBvciBiZWZvcmUgdGhpcyB0aW1lc3RhbXAgY291bnQgYXMgb24gdGltZS4AAAAIZGVhZGxpbmUAAAAGAAAAAAAAAAVpbmRleAAAAAAAAAQAAAAAAAAACHBhaWRfb3V0AAAAAQAAAAAAAAAJcmVjaXBpZW50AAAAAAAAEwAAADVNaXNzZWQgY29udHJpYnV0aW9ucyB0aGF0IGNvbGxhdGVyYWwgY291bGQgbm90IGNvdmVyLgAAAAAAAAlzaG9ydGZhbGwAAAAAAAAL",
        "AAAAAQAAAAAAAAAAAAAABkNpcmNsZQAAAAAADgAAAAAAAAAFYWRtaW4AAAAAAAATAAAASUFtb3VudCBsb2NrZWQgYnkgZWFjaCBtZW1iZXIgb24gam9pbjsgdXNlZCB0byBjb3ZlciBtaXNzZWQgY29udHJpYnV0aW9ucy4AAAAAAAARY29sbGF0ZXJhbF9hbW91bnQAAAAAAAALAAAAPkFtb3VudCBldmVyeSBtZW1iZXIgcGF5cyBpbnRvIGVhY2ggcm91bmQsIGluIHRva2VuIGJhc2UgdW5pdHMuAAAAAAATY29udHJpYnV0aW9uX2Ftb3VudAAAAAALAAAAAAAAAApjcmVhdGVkX2F0AAAAAAAGAAAANkluZGV4IG9mIHRoZSByb3VuZCBjdXJyZW50bHkgY29sbGVjdGluZyBjb250cmlidXRpb25zLgAAAAAADWN1cnJlbnRfcm91bmQAAAAAAAAEAAAAAAAAAAJpZAAAAAAABgAAAAAAAAALbWF4X21lbWJlcnMAAAAABAAAABZNZW1iZXJzIGluIGpvaW4gb3JkZXIuAAAAAAAHbWVtYmVycwAAAAPqAAAAEwAAAAAAAAAMcGF5b3V0X29yZGVyAAAH0AAAAAtQYXlvdXRPcmRlcgAAAABLUmVjaXBpZW50IG9mIHJvdW5kIGBpYCBpcyBgcGF5b3V0X3F1ZXVlW2ldYC4gRW1wdHkgdW50aWwgdGhlIGNpcmNsZSBzdGFydHMuAAAAAAxwYXlvdXRfcXVldWUAAAPqAAAAEwAAAAAAAAALcGVyaW9kX3NlY3MAAAAABgAAADhMZWRnZXIgdGltZXN0YW1wIG9mIGBzdGFydGA7IDAgd2hpbGUgdGhlIGNpcmNsZSBpcyBvcGVuLgAAAApzdGFydGVkX2F0AAAAAAAGAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAMQ2lyY2xlU3RhdHVzAAAAPlNFUC00MSB0b2tlbiAobm9ybWFsbHkgYSBTdGVsbGFyIEFzc2V0IENvbnRyYWN0IHN1Y2ggYXMgVVNEQykuAAAAAAAFdG9rZW4AAAAAAAAT",
        "AAAAAwAAADdIb3cgdGhlIHBheW91dCBxdWV1ZSBpcyBkZWNpZGVkIHdoZW4gdGhlIGNpcmNsZSBzdGFydHMuAAAAAAAAAAALUGF5b3V0T3JkZXIAAAAAAgAAACpNZW1iZXJzIGFyZSBwYWlkIGluIHRoZSBvcmRlciB0aGV5IGpvaW5lZC4AAAAAAAlKb2luT3JkZXIAAAAAAAAAAAAAR01lbWJlcnMgYXJlIHBhaWQgaW4gYSBkZXRlcm1pbmlzdGljIHBzZXVkby1yYW5kb20gb3JkZXIgZml4ZWQgYXQgc3RhcnQuAAAAAAhTaHVmZmxlZAAAAAE=",
        "AAAAAwAAAFBMaWZlY3ljbGUgb2YgYSBjaXJjbGU6IE9wZW4gLT4gQWN0aXZlIC0+IENvbXBsZXRlZCAtPiBDbG9zZWQsIG9yIE9wZW4gLT4gQ2xvc2VkLgAAAAAAAAAMQ2lyY2xlU3RhdHVzAAAABAAAAEhBY2NlcHRpbmcgbWVtYmVyczsgY29sbGF0ZXJhbCBjYW4gYmUgd2l0aGRyYXduIHdpdGggYGV4aXRfYmVmb3JlX3N0YXJ0YC4AAAAET3BlbgAAAAAAAAATUm91bmRzIGFyZSBydW5uaW5nLgAAAAAGQWN0aXZlAAAAAAABAAAAQEV2ZXJ5IG1lbWJlciBoYXMgcmVjZWl2ZWQgb25lIHBheW91dDsgY29sbGF0ZXJhbCBhd2FpdHMgYGNsb3NlYC4AAAAJQ29tcGxldGVkAAAAAAAAAgAAAC1Db2xsYXRlcmFsIGhhcyBiZWVuIHJldHVybmVkLiBUZXJtaW5hbCBzdGF0ZS4AAAAAAAAGQ2xvc2VkAAAAAAAD",
        "AAAAAQAAAAAAAAAAAAAADE1lbWJlclN0YXR1cwAAAAgAAAAmQ29sbGF0ZXJhbCBzdGlsbCBoZWxkIGZvciB0aGlzIG1lbWJlci4AAAAAABRjb2xsYXRlcmFsX3JlbWFpbmluZwAAAAsAAABEU2V0IHRoZSBmaXJzdCB0aW1lIGEgbWlzc2VkIGNvbnRyaWJ1dGlvbiBpcyBjb3ZlcmVkIGZyb20gY29sbGF0ZXJhbC4AAAAJZGVmYXVsdGVkAAAAAAAAAQAAAAAAAAAEbGF0ZQAAAAQAAAAAAAAABm1lbWJlcgAAAAAAEwAAAAAAAAAGbWlzc2VkAAAAAAAEAAAAAAAAAAdvbl90aW1lAAAAAAQAAABDUm91bmQgaW4gd2hpY2ggdGhpcyBtZW1iZXIgaXMgcGFpZC4gYE5vbmVgIHVudGlsIHRoZSBjaXJjbGUgc3RhcnRzLgAAAAAMcGF5b3V0X3JvdW5kAAAD6AAAAAQAAAAAAAAAD3JlY2VpdmVkX3BheW91dAAAAAAB",
        "AAAABAAAAJNFdmVyeSBmYWlsdXJlIHRoZSBjaXJjbGUgY29udHJhY3QgY2FuIHJldHVybi4gQ29kZXMgYXJlIHN0YWJsZTogY2xpZW50cyBtYXAKdGhlbSB0byBodW1hbi1yZWFkYWJsZSBtZXNzYWdlcywgc28gbmV2ZXIgcmVudW1iZXIgYW4gZXhpc3RpbmcgdmFyaWFudC4AAAAAAAAAAAVFcnJvcgAAAAAAABMAAAAjTm8gY2lyY2xlIGV4aXN0cyB3aXRoIHRoZSBnaXZlbiBpZC4AAAAADkNpcmNsZU5vdEZvdW5kAAAAAAABAAAAMGBjb250cmlidXRpb25fYW1vdW50YCBtdXN0IGJlIGdyZWF0ZXIgdGhhbiB6ZXJvLgAAABNJbnZhbGlkQ29udHJpYnV0aW9uAAAAAAIAAAApYGNvbGxhdGVyYWxfYW1vdW50YCBtdXN0IG5vdCBiZSBuZWdhdGl2ZS4AAAAAAAARSW52YWxpZENvbGxhdGVyYWwAAAAAAAADAAAAK2BwZXJpb2Rfc2Vjc2AgaXMgb3V0c2lkZSB0aGUgYWxsb3dlZCByYW5nZS4AAAAADUludmFsaWRQZXJpb2QAAAAAAAAEAAAAK2BtYXhfbWVtYmVyc2AgaXMgb3V0c2lkZSB0aGUgYWxsb3dlZCByYW5nZS4AAAAAEUludmFsaWRNYXhNZW1iZXJzAAAAAAAABQAAADZUaGUgYWN0aW9uIHJlcXVpcmVzIHRoZSBjaXJjbGUgdG8gYmUgb3BlbiBmb3Igam9pbmluZy4AAAAAAAdOb3RPcGVuAAAAAAYAAAAtVGhlIGFjdGlvbiByZXF1aXJlcyB0aGUgY2lyY2xlIHRvIGJlIHJ1bm5pbmcuAAAAAAAACU5vdEFjdGl2ZQAAAAAAAAcAAAAtVGhlIGNpcmNsZSBhbHJlYWR5IGhhcyBgbWF4X21lbWJlcnNgIG1lbWJlcnMuAAAAAAAACkNpcmNsZUZ1bGwAAAAAAAgAAAAvVGhlIGFkZHJlc3MgaXMgYWxyZWFkeSBhIG1lbWJlciBvZiB0aGlzIGNpcmNsZS4AAAAADUFscmVhZHlNZW1iZXIAAAAAAAAJAAAAK1RoZSBhZGRyZXNzIGlzIG5vdCBhIG1lbWJlciBvZiB0aGlzIGNpcmNsZS4AAAAACU5vdE1lbWJlcgAAAAAAAAoAAAAyVGhlIGNpcmNsZSBjYW5ub3Qgc3RhcnQgdW50aWwgZXZlcnkgc2VhdCBpcyB0YWtlbi4AAAAAAAdOb3RGdWxsAAAAAAsAAAA0VGhlIG1lbWJlciBhbHJlYWR5IGNvbnRyaWJ1dGVkIHRvIHRoZSBjdXJyZW50IHJvdW5kLgAAABJBbHJlYWR5Q29udHJpYnV0ZWQAAAAAAAwAAABKUGF5b3V0IHJlcXVpcmVzIGV2ZXJ5IG1lbWJlciB0byBoYXZlIHBhaWQsIG9yIHRoZSBkZWFkbGluZSB0byBoYXZlIHBhc3NlZC4AAAAAAAxQYXlvdXROb3REdWUAAAANAAAAJFRoZSByZXF1ZXN0ZWQgcm91bmQgaGFzIG5vdCBzdGFydGVkLgAAAA1Sb3VuZE5vdEZvdW5kAAAAAAAADgAAADFUaGUgY2FsbGVyIGlzIG5vdCBhbGxvd2VkIHRvIHBlcmZvcm0gdGhpcyBhY3Rpb24uAAAAAAAADFVuYXV0aG9yaXplZAAAAA8AAABFQSBydW5uaW5nIGNpcmNsZSBjYW5ub3QgYmUgY2xvc2VkOyBmaW5pc2ggdGhlIHJlbWFpbmluZyByb3VuZHMgZmlyc3QuAAAAAAAAEUNhbm5vdENsb3NlQWN0aXZlAAAAAAAAEAAAACpUaGUgY2lyY2xlIHdhcyBhbHJlYWR5IGNsb3NlZCBhbmQgc2V0dGxlZC4AAAAAAA1BbHJlYWR5Q2xvc2VkAAAAAAAAEQAAACNBbiBhcml0aG1ldGljIG9wZXJhdGlvbiBvdmVyZmxvd2VkLgAAAAAIT3ZlcmZsb3cAAAASAAAANFRoZSBjb250cmFjdCBpbnN0YW5jZSBpcyBtaXNzaW5nIGl0cyBwcm90b2NvbCBhZG1pbi4AAAAOTm90SW5pdGlhbGl6ZWQAAAAAABM=",
        "AAAABQAAAAAAAAAAAAAABkNsb3NlZAAAAAAAAQAAAAZjbG9zZWQAAAAAAAMAAAAAAAAACWNpcmNsZV9pZAAAAAAAAAYAAAABAAAAAAAAAAhyZWZ1bmRlZAAAAAsAAAAAAAAANVRydWUgd2hlbiB0aGUgY2lyY2xlIHdhcyBjYW5jZWxsZWQgYmVmb3JlIGl0IHN0YXJ0ZWQuAAAAAAAACWNhbmNlbGxlZAAAAAAAAAEAAAAAAAAAAg==",
        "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" ]),
      options
    )
  }
  public readonly fromJSON = {
    join: this.txFromJSON<Result<void>>,
        admin: this.txFromJSON<Result<string>>,
        close: this.txFromJSON<Result<i128>>,
        start: this.txFromJSON<Result<void>>,
        payout: this.txFromJSON<Result<i128>>,
        upgrade: this.txFromJSON<Result<void>>,
        get_round: this.txFromJSON<Result<Round>>,
        contribute: this.txFromJSON<Result<void>>,
        get_circle: this.txFromJSON<Result<Circle>>,
        circle_count: this.txFromJSON<u64>,
        create_circle: this.txFromJSON<Result<u64>>,
        exit_before_start: this.txFromJSON<Result<void>>,
        get_member_status: this.txFromJSON<Result<MemberStatus>>
  }
}