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
