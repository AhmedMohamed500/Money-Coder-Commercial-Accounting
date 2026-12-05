import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/security";
import type { Permission } from "@/lib/permissions";
import { intersectPermissions, mergePermissions } from "@/lib/permissions";
import type { Prisma } from "@prisma/client";

const COOKIE_NAME = "money_coder_session";
const SESSION_DAYS = 7;

export async function lockActiveAccount(tx: Prisma.TransactionClient, userId: string) {
  const [user] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "User" WHERE id = ${userId}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
  return Boolean(user);
}

export async function createSessionRecord(tx: Prisma.TransactionClient, userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await tx.session.create({ data: { userId, tokenHash: sha256(token), expiresAt } });
  return { token, expiresAt };
}

export async function setSessionCookie({ token, expiresAt }: Awaited<ReturnType<typeof createSessionRecord>>) {
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) await db.session.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  store.delete(COOKIE_NAME);
}

export async function getSessionUser() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: {
        include: {
          memberships: {
            where: { status: "ACTIVE", deletedAt: null, organization: { deletedAt: null } },
            include: { organization: true },
          },
        },
      },
    },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.deletedAt) return null;
  return session.user;
}

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect("/auth/login");
  return user;
}

type GrantReader = Pick<Prisma.TransactionClient, "organizationMembership" | "engagementStaff">;

export async function organizationGrants(userId: string, organizationId: string, client: GrantReader = db) {
  const [membership, assignments] = await Promise.all([
    directMembership(userId, organizationId, client),
    delegatedGrants(userId, organizationId, client),
  ]);
  return new Set([
    ...(membership ? mergePermissions(membership.role, membership.permissions) : []),
    ...assignments.flatMap(assignment => assignment.permissions),
  ]);
}

function directMembership(userId: string, organizationId: string, client: GrantReader) {
  return client.organizationMembership.findFirst({
    where: { userId, organizationId, status: "ACTIVE", deletedAt: null, organization: { deletedAt: null } },
  });
}

export async function authorizeOrganization(userId: string, organizationId: string, permission: Permission, client: GrantReader = db) {
  const membership = await directMembership(userId, organizationId, client);
  if (membership && mergePermissions(membership.role, membership.permissions).includes(permission)) return membership;

  const assignments = await delegatedGrants(userId, organizationId, client);
  return assignments.find(assignment => assignment.permissions.includes(permission))?.membership ?? null;
}

async function delegatedGrants(userId: string, organizationId: string, client: GrantReader) {
  const assignments = await client.engagementStaff.findMany({
    where: {
      userId,
      engagement: { companyOrganizationId: organizationId, status: "ACTIVE", revokedAt: null, company: { deletedAt: null } },
      membership: {
        userId,
        status: "ACTIVE",
        deletedAt: null,
        organization: { deletedAt: null },
      },
    },
    include: { membership: true, engagement: { select: { officeOrganizationId: true, permissions: true } } },
  });
  return assignments.filter(assignment => assignment.membership.organizationId === assignment.engagement.officeOrganizationId)
    .map(assignment => ({
      membership: assignment.membership,
      permissions: intersectPermissions(
        intersectPermissions(assignment.permissions, assignment.engagement.permissions),
        mergePermissions(assignment.membership.role, assignment.membership.permissions),
      ),
    }));
}
