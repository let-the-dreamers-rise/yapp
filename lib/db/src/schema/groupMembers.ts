import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  doublePrecision,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const groupMembersTable = pgTable(
  "group_members",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id").notNull(),
    userId: integer("user_id").notNull(),
    role: text("role").notNull().default("member"),
    basisPoints: integer("basis_points").notNull().default(0),
    lifetimeFeesUsd: doublePrecision("lifetime_fees_usd").notNull().default(0),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    groupUserUnique: uniqueIndex("group_members_group_user_unique").on(t.groupId, t.userId),
  }),
);

export type GroupMemberRow = typeof groupMembersTable.$inferSelect;
