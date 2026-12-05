import type { MetaTransaction } from '@bloxchain/sdk';
import { getAddress, isAddress, isHex, type Address, type Hex } from 'viem';

/** JSON form of a Bloxchain MetaTransaction: uint256 fields are decimal strings, enums are numbers. */
export interface WireMetaTransaction {
  txRecord: {
    txId: string;
    releaseTime: string;
    status: number;
    params: {
      requester: Address;
      target: Address;
      value: string;
      gasLimit: string;
      operationType: Hex;
      executionSelector: Hex;
      executionParams: Hex;
    };
    message: Hex;
    resultHash: Hex;
    payment: { recipient: Address; nativeTokenAmount: string; erc20TokenAddress: Address; erc20TokenAmount: string };
  };
  params: {
    chainId: string;
    nonce: string;
    handlerContract: Address;
    handlerSelector: Hex;
    action: number;
    deadline: string;
    maxGasPrice: string;
    signer: Address;
  };
  message: Hex;
  signature: Hex;
  data: Hex;
}

const low = (h: Hex) => h.toLowerCase() as Hex;

/** Canonical wire form of a meta-transaction (bytes as lowercase hex, uint256 as decimal strings). */
export function toWire(m: MetaTransaction): WireMetaTransaction {
  const r = m.txRecord;
  const p = r.params;
  return {
    txRecord: {
      txId: String(r.txId),
      releaseTime: String(r.releaseTime),
      status: Number(r.status),
      params: {
        requester: p.requester,
        target: p.target,
        value: String(p.value),
        gasLimit: String(p.gasLimit),
        operationType: low(p.operationType),
        executionSelector: low(p.executionSelector),
        executionParams: low(p.executionParams),
      },
      message: low(r.message),
      resultHash: low(r.resultHash),
      payment: {
        recipient: r.payment.recipient,
        nativeTokenAmount: String(r.payment.nativeTokenAmount),
        erc20TokenAddress: r.payment.erc20TokenAddress,
        erc20TokenAmount: String(r.payment.erc20TokenAmount),
      },
    },
    params: {
      chainId: String(m.params.chainId),
      nonce: String(m.params.nonce),
      handlerContract: m.params.handlerContract,
      handlerSelector: low(m.params.handlerSelector),
      action: Number(m.params.action),
      deadline: String(m.params.deadline),
      maxGasPrice: String(m.params.maxGasPrice),
      signer: m.params.signer,
    },
    message: low(m.message),
    signature: low(m.signature),
    data: low(m.data),
  };
}

export class WireError extends Error {}

// Strict canonical parsing of untrusted JSON. One meta-transaction has exactly one wire form:
// exact key sets, uint256 as canonical decimal strings (no sign, no leading zeros, < 2^256),
// enums as JSON integers, addresses checksummed or all-lowercase, bytes as lowercase 0x hex.

type Obj = Record<string, unknown>;
const MAX_UINT256 = 2n ** 256n - 1n;

const obj = (v: unknown, path: string, keys: string[]): Obj => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.getPrototypeOf(v) !== Object.prototype)
    throw new WireError(`${path} must be an object`);
  const o = v as Obj;
  const extra = Object.keys(o).filter((k) => !keys.includes(k));
  if (extra.length) throw new WireError(`${path} has unknown fields: ${extra.join(', ')}`);
  const missing = keys.filter((k) => !(k in o));
  if (missing.length) throw new WireError(`${path} misses fields: ${missing.join(', ')}`);
  return o;
};
const uint = (o: Obj, k: string, path: string): bigint => {
  const v = o[k];
  if (typeof v !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(v) || BigInt(v) > MAX_UINT256)
    throw new WireError(`${path}.${k} must be a uint256 as a canonical decimal string`);
  return BigInt(v);
};
const uint8 = (o: Obj, k: string, path: string): number => {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 255) throw new WireError(`${path}.${k} must be a uint8 JSON integer`);
  return v;
};
const address = (o: Obj, k: string, path: string): Address => {
  const v = o[k];
  // strict: a mixed-case address must carry a valid EIP-55 checksum
  if (typeof v !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(v) || !isAddress(v, { strict: true }))
    throw new WireError(`${path}.${k} must be a 0x address (EIP-55 or lowercase)`);
  return getAddress(v);
};
const hex = (o: Obj, k: string, path: string, bytes?: number): Hex => {
  const v = o[k];
  if (typeof v !== 'string' || !/^0x([0-9a-f]{2})*$/.test(v) || !isHex(v)) throw new WireError(`${path}.${k} must be lowercase 0x hex bytes`);
  if (bytes !== undefined && v.length !== 2 + bytes * 2) throw new WireError(`${path}.${k} must be ${bytes} bytes`);
  return v as Hex;
};

/** Parses untrusted JSON into a MetaTransaction (strict shape; meaning is checked by `submit`). */
export function fromWire(input: unknown): MetaTransaction {
  const m = obj(input, 'metaTx', ['txRecord', 'params', 'message', 'signature', 'data']);
  const r = obj(m.txRecord, 'metaTx.txRecord', ['txId', 'releaseTime', 'status', 'params', 'message', 'resultHash', 'payment']);
  const tp = obj(r.params, 'metaTx.txRecord.params', [
    'requester',
    'target',
    'value',
    'gasLimit',
    'operationType',
    'executionSelector',
    'executionParams',
  ]);
  const pay = obj(r.payment, 'metaTx.txRecord.payment', ['recipient', 'nativeTokenAmount', 'erc20TokenAddress', 'erc20TokenAmount']);
  const mp = obj(m.params, 'metaTx.params', ['chainId', 'nonce', 'handlerContract', 'handlerSelector', 'action', 'deadline', 'maxGasPrice', 'signer']);
  return {
    txRecord: {
      txId: uint(r, 'txId', 'metaTx.txRecord'),
      releaseTime: uint(r, 'releaseTime', 'metaTx.txRecord'),
      status: uint8(r, 'status', 'metaTx.txRecord') as MetaTransaction['txRecord']['status'],
      params: {
        requester: address(tp, 'requester', 'metaTx.txRecord.params'),
        target: address(tp, 'target', 'metaTx.txRecord.params'),
        value: uint(tp, 'value', 'metaTx.txRecord.params'),
        gasLimit: uint(tp, 'gasLimit', 'metaTx.txRecord.params'),
        operationType: hex(tp, 'operationType', 'metaTx.txRecord.params', 32),
        executionSelector: hex(tp, 'executionSelector', 'metaTx.txRecord.params', 4),
        executionParams: hex(tp, 'executionParams', 'metaTx.txRecord.params'),
      },
      message: hex(r, 'message', 'metaTx.txRecord', 32),
      resultHash: hex(r, 'resultHash', 'metaTx.txRecord', 32),
      payment: {
        recipient: address(pay, 'recipient', 'metaTx.txRecord.payment'),
        nativeTokenAmount: uint(pay, 'nativeTokenAmount', 'metaTx.txRecord.payment'),
        erc20TokenAddress: address(pay, 'erc20TokenAddress', 'metaTx.txRecord.payment'),
        erc20TokenAmount: uint(pay, 'erc20TokenAmount', 'metaTx.txRecord.payment'),
      },
    },
    params: {
      chainId: uint(mp, 'chainId', 'metaTx.params'),
      nonce: uint(mp, 'nonce', 'metaTx.params'),
      handlerContract: address(mp, 'handlerContract', 'metaTx.params'),
      handlerSelector: hex(mp, 'handlerSelector', 'metaTx.params', 4),
      action: uint8(mp, 'action', 'metaTx.params') as MetaTransaction['params']['action'],
      deadline: uint(mp, 'deadline', 'metaTx.params'),
      maxGasPrice: uint(mp, 'maxGasPrice', 'metaTx.params'),
      signer: address(mp, 'signer', 'metaTx.params'),
    },
    message: hex(m, 'message', 'metaTx', 32),
    signature: hex(m, 'signature', 'metaTx', 65),
    data: hex(m, 'data', 'metaTx'),
  };
}
