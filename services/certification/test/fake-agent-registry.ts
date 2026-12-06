import type { AgentRegistry } from '../src/erc8004.js';

export class FakeAgentRegistry implements AgentRegistry {
  readonly cards = new Map<bigint, { owner: string; uri: string }>();
  readonly feedback = new Map<string, { tokenId: bigint; verifyUrl: string; revoked: boolean }>();
  txCount = 0;
  nextId = 1n;

  constructor(readonly licensr: string) {}

  private tx() {
    return '0x' + (++this.txCount).toString(16).padStart(64, '0');
  }

  async balanceOf(owner: string) {
    return BigInt([...this.cards.values()].filter((card) => card.owner.toLowerCase() === owner.toLowerCase()).length);
  }
  async ownerOf(tokenId: bigint) {
    return this.cards.get(tokenId)?.owner ?? null;
  }
  async tokenURI(tokenId: bigint) {
    return this.cards.get(tokenId)!.uri;
  }
  async register() {
    const tokenId = this.nextId++;
    this.cards.set(tokenId, { owner: this.licensr, uri: '' });
    return { tokenId, txHash: this.tx() };
  }
  async setAgentURI(tokenId: bigint, uri: string) {
    this.cards.get(tokenId)!.uri = uri;
    return this.tx();
  }
  async transfer(tokenId: bigint, to: string) {
    this.cards.get(tokenId)!.owner = to;
    return this.tx();
  }
  async certify(tokenId: bigint, uid: string, verifyUrl: string) {
    this.feedback.set(uid, { tokenId, verifyUrl, revoked: false });
    return this.tx();
  }
  async hasCertification(tokenId: bigint, uid: string, licensrAddress: string) {
    return this.licensr.toLowerCase() === licensrAddress.toLowerCase() && this.feedback.get(uid)?.tokenId === tokenId;
  }
  async revokeCertification(tokenId: bigint, uid: string) {
    const item = this.feedback.get(uid);
    if (!item || item.tokenId !== tokenId || item.revoked) return null;
    item.revoked = true;
    return this.tx();
  }
}
