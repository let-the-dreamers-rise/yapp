import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const linkPreviewsTable = pgTable("link_previews", {
  url: text("url").primaryKey(),
  title: text("title"),
  description: text("description"),
  imageUrl: text("image_url"),
  siteName: text("site_name"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export type LinkPreviewRow = typeof linkPreviewsTable.$inferSelect;
