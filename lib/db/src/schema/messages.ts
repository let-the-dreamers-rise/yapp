import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  doublePrecision,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

export const messagesTable = pgTable(
  "messages",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id").notNull(),
    userId: integer("user_id").notNull(),
    content: text("content").notNull(),
    parentId: integer("parent_id"),
    imageUrl: text("image_url"),
    mentionedUserIds: jsonb("mentioned_user_ids").$type<number[]>().default([]).notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    tipTotalUsd: doublePrecision("tip_total_usd").notNull().default(0),
    reactionCount: integer("reaction_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    parentIdx: index("messages_parent_idx").on(t.parentId),
    groupCreatedIdx: index("messages_group_created_idx").on(t.groupId, t.createdAt),
  }),
);

export type MessageRow = typeof messagesTable.$inferSelect;
