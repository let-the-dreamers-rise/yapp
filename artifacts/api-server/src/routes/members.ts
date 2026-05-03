import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, groupMembersTable, groupsTable, usersTable } from "@workspace/db";
import { serializeMember } from "../lib/serialize";
import { computeWeeklyScores, startOfWeek } from "../lib/activity";
import { reconcileGroupMembership } from "../lib/holder";

const router: IRouter = Router();

router.get("/groups/:id/members", async (req, res): Promise<void> => {
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const rows = await db
    .select({ m: groupMembersTable, u: usersTable })
    .from(groupMembersTable)
    .innerJoin(usersTable, eq(groupMembersTable.userId, usersTable.id))
    .where(eq(groupMembersTable.groupId, id));

  const scores = await computeWeeklyScores(id, startOfWeek());
  const scoreByUser = new Map(scores.map((s) => [s.userId, s.score]));

  res.json(rows.map((r) => serializeMember(r.m, r.u, scoreByUser.get(r.u.id) ?? 0)));
});

router.post("/groups/:id/join", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const idRaw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const groupId = Number(idRaw);
  if (!Number.isFinite(groupId)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, groupId));
  if (!group) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user) {
    res.status(401).json({ error: "User missing" });
    return;
  }

  // Membership is on-chain-derived: reconcile against the SPL balance and
  // only return the row if the user actually holds the coin. Non-holders
  // are routed to the buy flow — no more trust-me row inserts.
  await reconcileGroupMembership(group, user);

  const [existing] = await db
    .select()
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, groupId),
        eq(groupMembersTable.userId, userId),
      ),
    );

  if (!existing) {
    res.status(403).json({
      error:
        `You aren't a holder of $${group.ticker} yet. Buy in to unlock the room.`,
    });
    return;
  }
  res.json(serializeMember(existing, user, 0));
});

export default router;
