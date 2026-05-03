import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  doublePrecision,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const tipsTable = pgTable(
  "tips",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id").notNull(),
    messageId: integer("message_id").notNull(),
    fromUserId: integer("from_user_id").notNull(),
    toUserId: integer("to_user_id").notNull(),
    amountTokens: doublePrecision("amount_tokens").notNull(),
    amountUsd: doublePrecision("amount_usd").notNull(),
    txSignature: text("tx_signature"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    txSignatureUniq: uniqueIndex("tips_tx_signature_uniq").on(t.txSignature),
  }),
);

export type TipRow = typeof tipsTable.$inferSelect;
