import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { LoginBody } from "@workspace/api-zod";
import { serializeUser } from "../lib/serialize";

const router: IRouter = Router();

router.get("/me", async (req, res): Promise<void> => {
  const userId = req.session.userId;
  if (!userId) {
    res.json({ user: null });
    return;
  }
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));
  if (!user) {
    res.json({ user: null });
    return;
  }
  res.json({ user: serializeUser(user) });
});

router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const handle = parsed.data.xHandle.replace(/^@/, "").toLowerCase();
  let [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.xHandle, handle));
  if (!user) {
    [user] = await db
      .insert(usersTable)
      .values({
        xHandle: handle,
        displayName: parsed.data.displayName,
      })
      .returning();
  }
  if (!user) {
    res.status(500).json({ error: "Failed to create session" });
    return;
  }
  req.session.userId = user.id;
  res.json(serializeUser(user));
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  req.session.destroy(() => {
    res.status(204).end();
  });
});

export default router;
