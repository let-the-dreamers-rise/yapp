import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, groupMembersTable, usersTable } from "@workspace/db";
import { serializeMember } from "../lib/serialize";
import { computeWeeklyScores, startOfWeek } from "../lib/activity";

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

export default router;
