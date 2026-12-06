import { Interface, JsonRpcProvider } from 'ethers';
import { BASE } from './config.js';

export const ax1Payment = {
  resource: 'https://console.ax1.vc/api/dashboard/q-verdict/resource',
  network: 'eip155:8453',
  scheme: 'exact',
  asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  payTo: '0x7284D41b5b852F2bd4c99bDf95043D84452d299C',
  amount: '20000',
} as const;
const operationOrigin = new URL(ax1Payment.resource).origin;
const bytes32 = /^0x[0-9a-f]{64}$/i;
const events = new Interface([
  'event Transfer(address indexed from,address indexed to,uint256 value)',
  'event AuthorizationUsed(address indexed authorizer,bytes32 indexed nonce)',
]);
const same = (actual: unknown, expected: string) => typeof actual === 'string' && actual.toLowerCase() === expected.toLowerCase();

export interface Ax1Proof {
  operationId: string;
  wallet: string;
  tokenAddress: string;
  nonce: string;
}
export type Ax1PaymentResult =
  | { status: 'pending' | 'invalid' }
  | { status: 'paid'; transactionHash: string; grade: string; block: number };

interface PaymentReader {
  getNetwork(): Promise<{ chainId: bigint }>;
  getTransactionReceipt(hash: string): Promise<{
    status: number | null;
    blockNumber: number;
    confirmations(): Promise<number>;
    logs: readonly { address: string; data: string; topics: readonly string[] }[];
  } | null>;
}

export function checkAx1Payment(rpc: PaymentReader, fetcher = fetch) {
  return async (proof: Ax1Proof): Promise<Ax1PaymentResult> => {
    const url = new URL('/api/q-verdict/operations/' + encodeURIComponent(proof.operationId), operationOrigin);
    const response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(7_000) });
    if (response.status === 404) return { status: 'invalid' };
    if (!response.ok) throw new Error('AX1 operation lookup is unavailable');
    const data = await response.json();
    if (data?.operation_id !== proof.operationId) return { status: 'invalid' };
    if (response.status === 202) return { status: 'pending' };
    const { payment, result } = data;
    if (data.status !== 'paid' || payment?.status !== 'paid' || payment.network !== ax1Payment.network ||
        payment.amount_raw !== ax1Payment.amount || !bytes32.test(payment.tx_hash ?? '') ||
        !same(result?.metrics?.tokenAddress, proof.tokenAddress) ||
        typeof result.grade !== 'string' || !result.grade || result.grade.length > 64) {
      return { status: 'invalid' };
    }
    if ((await rpc.getNetwork()).chainId !== BASE.chainId) throw new Error('Payment RPC must serve Base');
    const receipt = await rpc.getTransactionReceipt(payment.tx_hash);
    if (!receipt || await receipt.confirmations() < 3) return { status: 'pending' };
    if (receipt.status !== 1) return { status: 'invalid' };

    const decoded = receipt.logs.filter(log => same(log.address, ax1Payment.asset)).map(log => events.parseLog(log));
    const transfers = decoded.filter(log => log?.name === 'Transfer' && same(log.args.to, ax1Payment.payTo));
    const authorizations = decoded.filter(log => log?.name === 'AuthorizationUsed');
    // The public operation identifies a transaction. Require an unambiguous settlement within it.
    if (transfers.length !== 1 || authorizations.length !== 1 ||
        !same(transfers[0]!.args.from, proof.wallet) || transfers[0]!.args.value !== BigInt(ax1Payment.amount) ||
        !same(authorizations[0]!.args.authorizer, proof.wallet) || !same(authorizations[0]!.args.nonce, proof.nonce)) {
      return { status: 'invalid' };
    }
    return { status: 'paid', transactionHash: payment.tx_hash.toLowerCase(), grade: result.grade, block: receipt.blockNumber };
  };
}

export function ax1PaymentReader(rpcUrl: string) {
  return checkAx1Payment(new JsonRpcProvider(rpcUrl, Number(BASE.chainId)));
}
