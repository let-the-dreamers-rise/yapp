import type { UserRow, GroupRow, GroupMemberRow, MessageRow, TipRow } from "@workspace/db";

export function serializeUser(u: UserRow) {
  return {
    id: u.id,
    xHandle: u.xHandle,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    walletAddress: u.walletAddress,
    createdAt: u.createdAt.toISOString(),
  };
}

export function serializeGroup(g: GroupRow, memberCount: number) {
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
    marketCapUsd: g.marketCapUsd,
    volume24hUsd: g.volume24hUsd,
    lifetimeFeesUsd: g.lifetimeFeesUsd,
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
  return {
    id: m.id,
    groupId: m.groupId,
    user: serializeUser(user),
    content: m.content,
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
