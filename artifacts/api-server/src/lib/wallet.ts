import nacl from "tweetnacl";
import bs58 from "bs58";

export const WALLET_NONCE_TTL_MS = 5 * 60 * 1000;

export function buildWalletChallengeMessage(
  nonce: string,
  xHandle: string,
): string {
  return [
    "GROUPCHAT wallet link",
    "",
    `Account: @${xHandle}`,
    `Nonce: ${nonce}`,
    "",
    "Sign this message to prove you control this Solana wallet.",
    "It does NOT authorize any transaction or transfer of funds.",
  ].join("\n");
}

export interface WalletVerifyInput {
  message: string;
  signatureBase58: string;
  publicKeyBase58: string;
}

export function verifyWalletSignature(input: WalletVerifyInput): boolean {
  let publicKey: Uint8Array;
  let signature: Uint8Array;
  try {
    publicKey = bs58.decode(input.publicKeyBase58);
    signature = bs58.decode(input.signatureBase58);
  } catch {
    return false;
  }
  if (publicKey.length !== 32 || signature.length !== 64) return false;
  const msg = new TextEncoder().encode(input.message);
  return nacl.sign.detached.verify(msg, signature, publicKey);
}
