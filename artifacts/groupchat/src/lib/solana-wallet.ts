type SolanaProvider = {
  isPhantom?: boolean;
  publicKey?: { toString(): string } | null;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{
    publicKey: { toString(): string };
  }>;
  disconnect?(): Promise<void>;
  signMessage(
    message: Uint8Array,
    encoding?: "utf8",
  ): Promise<{ signature: Uint8Array; publicKey?: { toString(): string } }>;
  signAndSendTransaction?(
    tx: unknown,
  ): Promise<{ signature: string; publicKey?: { toString(): string } }>;
  signTransaction?<T>(tx: T): Promise<T>;
};

declare global {
  interface Window {
    solana?: SolanaProvider;
    phantom?: { solana?: SolanaProvider };
    solflare?: SolanaProvider;
  }
}

export type DetectedWallet = {
  name: string;
  provider: SolanaProvider;
};

export function detectWallet(): DetectedWallet | null {
  if (typeof window === "undefined") return null;
  const phantom = window.phantom?.solana ?? window.solana;
  if (phantom?.isPhantom) return { name: "Phantom", provider: phantom };
  if (window.solflare) return { name: "Solflare", provider: window.solflare };
  if (window.solana) return { name: "Solana wallet", provider: window.solana };
  return null;
}

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j]! << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = "";
  for (let i = 0; i < zeros; i++) out += "1";
  for (let i = digits.length - 1; i >= 0; i--) out += BASE58_ALPHABET[digits[i]!];
  return out;
}

export async function signLinkMessage(
  provider: SolanaProvider,
  message: string,
): Promise<{ publicKey: string; signatureBase58: string }> {
  await provider.connect();
  const encoded = new TextEncoder().encode(message);
  const result = await provider.signMessage(encoded, "utf8");
  const publicKey =
    result.publicKey?.toString() ?? provider.publicKey?.toString();
  if (!publicKey) throw new Error("Wallet did not return a public key");
  return {
    publicKey,
    signatureBase58: encodeBase58(result.signature),
  };
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * Sign + broadcast a backend-built transaction. Returns the on-chain signature
 * once the wallet acks it. Caller is expected to poll the backend's confirm
 * endpoint, which checks finality via the RPC.
 */
export async function signAndSendBase64Tx(
  provider: SolanaProvider,
  txBase64: string,
): Promise<string> {
  await provider.connect();
  const raw = base64ToUint8(txBase64);

  // Phantom-style helper that signs + sends in one call
  if (provider.signAndSendTransaction) {
    const { VersionedTransaction } = await import("@solana/web3.js");
    const vt = VersionedTransaction.deserialize(raw);
    const out = await provider.signAndSendTransaction(vt);
    return out.signature;
  }

  // Fallback: signTransaction + manual sendRawTransaction over public RPC
  if (provider.signTransaction) {
    const { VersionedTransaction, Connection } = await import(
      "@solana/web3.js"
    );
    const vt = VersionedTransaction.deserialize(raw);
    const signed = await provider.signTransaction(vt);
    const conn = new Connection(
      "https://api.mainnet-beta.solana.com",
      "confirmed",
    );
    const sig = await conn.sendRawTransaction(signed.serialize(), {
      skipPreflight: false,
      maxRetries: 3,
    });
    return sig;
  }

  throw new Error(
    "Connected wallet doesn't support transaction signing. Use Phantom or Solflare.",
  );
}
