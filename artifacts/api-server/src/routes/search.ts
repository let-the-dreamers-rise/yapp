import { Router, type IRouter } from "express";
import { db, groupsTable, usersTable } from "@workspace/db";
import { ilike, or, desc } from "drizzle-orm";
import { serializeGroup, serializeUser } from "../lib/serialize";

const router: IRouter = Router();

router.get("/search", async (req, res): Promise<void> => {
  const qRaw = req.query["q"];
  const q = typeof qRaw === "string" ? qRaw.trim() : "";
  if (!q) {
    res.json({ groups: [], users: [] });
    return;
  }
  const limitRaw = Number(req.query["limit"] ?? 10);
  const limit = Math.max(1, Math.min(30, Number.isFinite(limitRaw) ? limitRaw : 10));
  const like = `%${q.replace(/[%_]/g, (c) => `\\${c}`)}%`;
  const tickerQ = q.replace(/^\$/, "").toUpperCase();
  const handleQ = q.replace(/^@/, "").toLowerCase();

  const groups = await db
    .select()
    .from(groupsTable)
    .where(
      or(
        ilike(groupsTable.name, like),
        ilike(groupsTable.ticker, `%${tickerQ}%`),
        ilike(groupsTable.description, like),
      ),
    )
    .orderBy(desc(groupsTable.volume24hUsd))
    .limit(limit);

  const users = await db
    .select()
    .from(usersTable)
    .where(or(ilike(usersTable.xHandle, `%${handleQ}%`), ilike(usersTable.displayName, like)))
    .limit(limit);

  res.json({
    groups: groups.map((g) => serializeGroup(g, 0)),
    users: users.map(serializeUser),
  });
});

export default router;
