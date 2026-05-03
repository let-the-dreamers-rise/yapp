import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  doublePrecision,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const groupsTable = pgTable(
  "groups",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    ticker: text("ticker").notNull(),
    description: text("description").notNull(),
    imageUrl: text("image_url"),
    tokenMint: text("token_mint"),
    feeShareConfig: text("fee_share_config"),
    bagsRequestId: text("bags_request_id"),
    status: text("status").notNull().default("live"),
    createdById: integer("created_by_id").notNull(),
    priceUsd: doublePrecision("price_usd").notNull().default(0),
    marketCapUsd: doublePrecision("market_cap_usd").notNull().default(0),
    volume24hUsd: doublePrecision("volume_24h_usd").notNull().default(0),
    lifetimeFeesUsd: doublePrecision("lifetime_fees_usd").notNull().default(0),
    holderCount: integer("holder_count").notNull().default(0),
    lastRebalanceAt: timestamp("last_rebalance_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    tickerUnique: uniqueIndex("groups_ticker_unique").on(t.ticker),
  }),
);

export type GroupRow = typeof groupsTable.$inferSelect;
