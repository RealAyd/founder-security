/** A passkey made of software, so tests can sign in the way a real device does, and also get things wrong on purpose. */
type Cbor = number | string | Uint8Array | Map<number | string, Cbor>;

const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const utf8 = (s: string) => new TextEncoder().encode(s);
export const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sha256 = async (bytes: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));

function cbor(value: Cbor): Uint8Array {
  const head = (major: number, n: number) => (n < 24 ? new Uint8Array([(major << 5) | n]) : n < 256 ? new Uint8Array([(major << 5) | 24, n]) : new Uint8Array([(major << 5) | 25, n >> 8, n & 255]));
  if (typeof value === 'number') return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === 'string') return join(head(3, utf8(value).length), utf8(value));
  if (value instanceof Uint8Array) return join(head(2, value.length), value);
  return join(head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)]));
}

/** WebCrypto gives a signature as two plain numbers. Passkeys send them wrapped in DER. */
function der(raw: Uint8Array): Uint8Array {
  const int = (bytes: Uint8Array) => {
    let b = bytes;
    while (b.length > 1 && b[0] === 0) b = b.slice(1);
    if (b[0]! & 0x80) b = join(new Uint8Array([0]), b);
    return join(new Uint8Array([2, b.length]), b);
  };
  const body = join(int(raw.slice(0, 32)), int(raw.slice(32)));
  return join(new Uint8Array([0x30, body.length]), body);
}

export type Wrong = { origin?: string; rpId?: string; verified?: boolean; challenge?: string; handle?: string };

export class SoftKey {
  readonly id = crypto.getRandomValues(new Uint8Array(16));
  private counter = 0;
  private handle = '';
  private constructor(private readonly keys: CryptoKeyPair) {}

  static async make() {
    return new SoftKey((await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair);
  }

  private async authData(rpId: string, verified: boolean, extra?: Uint8Array) {
    this.counter += 1;
    const flags = 0x01 | (verified ? 0x04 : 0) | 0x08 | 0x10 | (extra ? 0x40 : 0);
    const counter = new Uint8Array(4);
    new DataView(counter.buffer).setUint32(0, this.counter);
    return join(await sha256(utf8(rpId)), new Uint8Array([flags]), counter, extra ?? new Uint8Array());
  }
  private client(type: string, challenge: string, origin: string) {
    return utf8(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  async register(options: { challenge: string; rp: { id?: string }; user: { id: string } }, wrong: Wrong = {}) {
    this.handle = options.user.id;
    const jwk = (await crypto.subtle.exportKey('jwk', this.keys.publicKey)) as JsonWebKey;
    const cose = cbor(new Map<number, Cbor>([[1, 2], [3, -7], [-1, 1], [-2, fromB64(jwk.x!)], [-3, fromB64(jwk.y!)]]));
    const attested = join(new Uint8Array(16), new Uint8Array([0, this.id.length]), this.id, cose);
    const authData = await this.authData(wrong.rpId ?? options.rp.id!, wrong.verified ?? true, attested);
    return {
      id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {},
      response: {
        clientDataJSON: b64(this.client('webauthn.create', wrong.challenge ?? options.challenge, wrong.origin ?? 'http://localhost:5173')),
        attestationObject: b64(cbor(new Map<string, Cbor>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]))), transports: ['internal'],
      },
    };
  }

  async sign(options: { challenge: string; rpId?: string }, wrong: Wrong = {}) {
    const authData = await this.authData(wrong.rpId ?? options.rpId!, wrong.verified ?? true);
    const client = this.client('webauthn.get', wrong.challenge ?? options.challenge, wrong.origin ?? 'http://localhost:5173');
    const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.keys.privateKey, join(authData, await sha256(client))));
    return {
      id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(client), authenticatorData: b64(authData), signature: b64(der(signature)), userHandle: wrong.handle ?? this.handle },
    };
  }
}
