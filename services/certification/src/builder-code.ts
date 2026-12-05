import type { Hex } from 'viem';

// ERC-8021 transaction attribution, Schema 0 (canonical code registry of the host chain).
// Spec: https://eips.ethereum.org/EIPS/eip-8021 (draft, ethereum/ERCs#1209). Read from the end of calldata:
//   txData ‖ codes (ASCII, ',' between codes) ‖ codesLength (1 byte) ‖ schemaId (1 byte, 0x00) ‖ marker (16 bytes)

/** ERC-8021 marker: the last 16 bytes of attributed calldata ("8021" repeated). */
export const ERC8021_MARKER = '0x80218021802180218021802180218021';
const MARKER = ERC8021_MARKER.slice(2);
const MARKER_BYTES = 16;
/** A code is 7-bit ASCII without the ',' delimiter; spaces and control characters are rejected too. */
const CODE = /^[\x21-\x2b\x2d-\x7e]+$/;

/** Schema 0 suffix for the given codes. Throws on an empty list, an invalid code or more than 255 bytes of codes. */
export function erc8021Suffix(codes: string[]): Hex {
  if (codes.length === 0) throw new Error('ERC-8021 suffix needs at least one code');
  for (const code of codes) {
    if (!CODE.test(code)) throw new Error(`Invalid ERC-8021 code ${JSON.stringify(code)}: printable ASCII without ',' or spaces`);
  }
  const ascii = Buffer.from(codes.join(','), 'ascii');
  if (ascii.length > 255) throw new Error('ERC-8021 codes exceed 255 bytes');
  return `0x${ascii.toString('hex')}${ascii.length.toString(16).padStart(2, '0')}00${MARKER}`;
}

/** Schema 0 codes from the end of calldata; null when there is no well-formed Schema 0 suffix. */
export function parseErc8021Suffix(calldata: Hex): { codes: string[] } | null {
  if (!/^0x([0-9a-fA-F]{2})*$/.test(calldata)) return null;
  const bytes = Buffer.from(calldata.slice(2), 'hex');
  const schemaAt = bytes.length - MARKER_BYTES - 1;
  if (schemaAt < 1 || bytes.subarray(schemaAt + 1).toString('hex') !== MARKER || bytes[schemaAt] !== 0) return null;
  const length = bytes[schemaAt - 1];
  const start = schemaAt - 1 - length;
  if (start < 0) return null;
  const text = bytes.subarray(start, schemaAt - 1);
  if (text.some((b) => b > 0x7f)) return null;
  const codes = text.toString('ascii');
  return { codes: codes ? codes.split(',') : [] };
}

/** The suffix for one builder code, or undefined when no code is configured. */
export const builderCodeSuffix = (code: string | undefined): Hex | undefined => (code ? erc8021Suffix([code]) : undefined);

/** Calldata with the builder code suffix appended; unchanged when the code is empty or undefined. */
export function withBuilderCode(data: Hex, code: string | undefined): Hex {
  const suffix = builderCodeSuffix(code);
  return suffix ? `${data}${suffix.slice(2)}` : data;
}
