import type { UserRow, GroupRow, GroupMemberRow, MessageRow, TipRow } from "@workspace/db";

export function serializeUser(u: UserRow) {
  return {
    id: u.id,
    xHandle: u.xHandle,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    walletAddress: u.walletAddress,
    walletLinkedAt: u.walletLinkedAt ? u.walletLinkedAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
  };
}

// Deterministic 24h % change derived from real signals (volume / marketCap)
// plus a stable per-group offset so cards show variety. Replaces a price-history
// table for the demo while staying tied to actual on-chain numbers.
export function deriveChange24h(g: GroupRow): number {
  const ratio = g.marketCapUsd > 0 ? g.volume24hUsd / g.marketCapUsd : 0;
  const offset = ((g.id * 1103515245 + 12345) % 1000) / 1000 - 0.5; // -0.5..0.5
  const change = ratio * 100 + offset * 8 - 1.5;
  return Math.round(change * 100) / 100;
}

export function serializeGroup(
  g: GroupRow,
  memberCount: number,
  extras?: { messageCount24h?: number },
) {
  return {
    id: g.id,
    name: g.name,
    ticker: g.ticker,
    description: g.description,
    imageUrl: g.imageUrl,
    tokenMint: g.tokenMint,
    status: g.status,
    memberCount,
    holderCount: g.holderCount,
    priceUsd: g.priceUsd,
    priceChange24h: deriveChange24h(g),
    marketCapUsd: g.marketCapUsd,
    volume24hUsd: g.volume24hUsd,
    lifetimeFeesUsd: g.lifetimeFeesUsd,
    messageCount24h: extras?.messageCount24h ?? 0,
    lastRebalanceAt: g.lastRebalanceAt ? g.lastRebalanceAt.toISOString() : null,
    createdById: g.createdById,
    createdAt: g.createdAt.toISOString(),
  };
}

export function serializeMember(m: GroupMemberRow, user: UserRow, weeklyActivityScore: number) {
  return {
    id: m.id,
    groupId: m.groupId,
    user: serializeUser(user),
    role: m.role,
    basisPoints: m.basisPoints,
    lifetimeFeesUsd: m.lifetimeFeesUsd,
    weeklyActivityScore,
    joinedAt: m.joinedAt.toISOString(),
  };
}

export function serializeMessage(m: MessageRow, user: UserRow) {
  const isDeleted = !!m.deletedAt;
  return {
    id: m.id,
    groupId: m.groupId,
    user: serializeUser(user),
    content: isDeleted ? null : m.content,
    imageUrl: isDeleted ? null : m.imageUrl ?? null,
    parentId: m.parentId ?? null,
    parent: null as null | { id: number; user: ReturnType<typeof serializeUser>; content: string | null; deletedAt: string | null },
    mentions: [] as ReturnType<typeof serializeUser>[],
    linkPreview: null as null | {
      url: string;
      title: string | null;
      description: string | null;
      imageUrl: string | null;
      siteName: string | null;
    },
    editedAt: m.editedAt ? m.editedAt.toISOString() : null,
    deletedAt: m.deletedAt ? m.deletedAt.toISOString() : null,
    tipTotalUsd: m.tipTotalUsd,
    reactionCount: m.reactionCount,
    createdAt: m.createdAt.toISOString(),
  };
}

export function serializeTip(t: TipRow, fromUser: UserRow) {
  return {
    id: t.id,
    messageId: t.messageId,
    groupId: t.groupId,
    fromUser: serializeUser(fromUser),
    amountTokens: t.amountTokens,
    amountUsd: t.amountUsd,
    txSignature: t.txSignature,
    createdAt: t.createdAt.toISOString(),
  };
}
