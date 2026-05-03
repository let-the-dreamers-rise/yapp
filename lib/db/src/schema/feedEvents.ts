import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  doublePrecision,
} from "drizzle-orm/pg-core";

export const feedEventsTable = pgTable("feed_events", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  groupId: integer("group_id").notNull(),
  actorId: integer("actor_id").notNull(),
  summary: text("summary").notNull(),
  amountUsd: doublePrecision("amount_usd"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type FeedEventRow = typeof feedEventsTable.$inferSelect;
