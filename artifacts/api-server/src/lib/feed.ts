import { db, feedEventsTable } from "@workspace/db";

export async function recordFeedEvent(input: {
  kind: "launch" | "tip" | "rebalance" | "message" | "buy" | "sell";
  groupId: number;
  actorId: number;
  summary: string;
  amountUsd?: number | null;
}): Promise<void> {
  await db.insert(feedEventsTable).values({
    kind: input.kind,
    groupId: input.groupId,
    actorId: input.actorId,
    summary: input.summary,
    amountUsd: input.amountUsd ?? null,
  });
}
