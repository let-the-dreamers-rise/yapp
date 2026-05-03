import { pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const usersTable = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    xHandle: text("x_handle").notNull(),
    xUserId: text("x_user_id"),
    displayName: text("display_name").notNull(),
    avatarUrl: text("avatar_url"),
    walletAddress: text("wallet_address"),
    walletLinkedAt: timestamp("wallet_linked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    xHandleUnique: uniqueIndex("users_x_handle_unique").on(t.xHandle),
    xUserIdUnique: uniqueIndex("users_x_user_id_unique").on(t.xUserId),
  }),
);

export type UserRow = typeof usersTable.$inferSelect;
