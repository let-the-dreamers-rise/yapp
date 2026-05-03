import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const reactionsTable = pgTable(
  "reactions",
  {
    id: serial("id").primaryKey(),
    messageId: integer("message_id").notNull(),
    userId: integer("user_id").notNull(),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    messageUserEmojiUnique: uniqueIndex("reactions_message_user_emoji_unique").on(
      t.messageId,
      t.userId,
      t.emoji,
    ),
  }),
);

export type ReactionRow = typeof reactionsTable.$inferSelect;
