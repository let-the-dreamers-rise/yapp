import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { z } from "zod";

const router: IRouter = Router();

const isProd = process.env["NODE_ENV"] === "production";

const LoginBody = z.object({
  xHandle: z.string().min(1).max(32),
});

/**
 * POST /dev/login
 * Test-only shortcut to establish a session for an existing user.
 * Hard-disabled in production.
 */
router.post("/dev/login", async (req, res): Promise<void> => {
  if (isProd) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Missing xHandle" });
    return;
  }
  const handle = parsed.data.xHandle.replace(/^@/, "").toLowerCase();
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.xHandle, handle));
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  req.session.userId = user.id;
  req.session.save((err) => {
    if (err) {
      res.status(500).json({ error: "Session error" });
      return;
    }
    res.json({ ok: true, userId: user.id, xHandle: user.xHandle });
  });
});

export default router;
