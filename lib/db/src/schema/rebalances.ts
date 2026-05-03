import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";

export const rebalancesTable = pgTable("rebalances", {
  id: serial("id").primaryKey(),
  groupId: integer("group_id").notNull(),
  txSignature: text("tx_signature").notNull(),
  bagsRequestId: text("bags_request_id").notNull(),
  changes: jsonb("changes").notNull().$type<
    { userId: number; xHandle: string; previousBps: number; newBps: number }[]
  >(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

export type RebalanceRow = typeof rebalancesTable.$inferSelect;
