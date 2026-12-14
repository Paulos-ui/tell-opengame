import type { DataConnection, Peer as PeerT } from 'peerjs';
import type { CharId } from '../roster';

/** Bumped whenever the simulation changes, so mismatched builds refuse to play. */
export const NET_VERSION = 3;
const PREFIX = 'tell-opengame-r';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export type NetMsg =
  | { t: 'hello'; v: number; char: CharId }
  | { t: 'start'; chars: [CharId, CharId] }
  | { t: 'in'; e: number; f: number; v: number }
  | { t: 'hash'; f: number; h: number }
  | { t: 'rematch' }
  | { t: 'bye' };

export function newCode(): string {
  let s = '';
  const r = new Uint32Array(6);
  crypto.getRandomValues(r);
  for (const n of r) s += LETTERS[n % LETTERS.length];
  return s;
}

export function cleanCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
}

/**
 * A peer-to-peer data channel between two browsers. The public PeerJS
 * broker only introduces the two peers; the fight's inputs then travel
 * directly between them over WebRTC.
 */
export class Link {
  onMessage: (m: NetMsg) => void = () => {};
  onClose: () => void = () => {};
  private closed = false;

  private constructor(private peer: PeerT, private conn: DataConnection) {
    conn.on('data', (d) => this.onMessage(d as NetMsg));
    conn.on('close', () => this.close());
    conn.on('error', () => this.close());
  }

  send(m: NetMsg): void {
    if (!this.closed && this.conn.open) this.conn.send(m);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try { this.conn.close(); } catch { /* already closed */ }
    try { this.peer.destroy(); } catch { /* already destroyed */ }
    this.onClose();
  }

  private static async peer(id?: string): Promise<PeerT> {
    const { Peer } = await import('peerjs');
    return new Promise((resolve, reject) => {
      const p = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
      const fail = (e: unknown) => { p.destroy(); reject(e); };
      p.once('open', () => { p.off('error', fail); resolve(p); });
      p.once('error', fail);
    });
  }

  /** Open a room. Resolves with the code at once; `connected` resolves when a friend joins. */
  static async host(): Promise<{ code: string; peer: PeerT; connected: Promise<Link> }> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = newCode();
      try {
        const peer = await Link.peer(PREFIX + code);
        const connected = new Promise<Link>((resolve) => {
          peer.on('connection', (conn) => {
            conn.on('open', () => resolve(new Link(peer, conn)));
          });
        });
        return { code, peer, connected };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr;
  }

  static async join(code: string): Promise<Link> {
    const peer = await Link.peer();
    return new Promise((resolve, reject) => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      const timer = window.setTimeout(() => { peer.destroy(); reject(new Error('timeout')); }, 45000);
      peer.once('error', (e) => { window.clearTimeout(timer); peer.destroy(); reject(e); });
      conn.on('open', () => { window.clearTimeout(timer); resolve(new Link(peer, conn)); });
    });
  }
}
