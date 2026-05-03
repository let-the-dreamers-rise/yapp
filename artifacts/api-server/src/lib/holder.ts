import { and, eq } from "drizzle-orm";
import { db, groupMembersTable } from "@workspace/db";

export async function isGroupHolder(
  groupId: number,
  userId: number,
): Promise<boolean> {
  const [member] = await db
    .select({ userId: groupMembersTable.userId })
    .from(groupMembersTable)
    .where(
      and(
        eq(groupMembersTable.groupId, groupId),
        eq(groupMembersTable.userId, userId),
      ),
    );
  return Boolean(member);
}
