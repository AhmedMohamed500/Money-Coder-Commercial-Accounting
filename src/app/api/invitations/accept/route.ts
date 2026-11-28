import { db } from "@/lib/db";
import { getSessionUser, lockActiveAccount } from "@/lib/auth";
import { sha256 } from "@/lib/security";
import { isOwnerRole, roleMatchesOrganization, validPermissions } from "@/lib/permissions";
import { accountRedirect } from "@/lib/request-security";
import { loginDestination } from "@/lib/login-destination";
export async function GET(request:Request) {
  const url=new URL(request.url);
  const token=url.searchParams.get("token");
  const reply = (ok: boolean) => accountRedirect(`/dashboard?invite=${ok ? "accepted" : "invalid"}`);
  if(!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return reply(false);
  const user=await getSessionUser();
  if(!user) {
    const next = loginDestination(`/api/invitations/accept?token=${token}`);
    return accountRedirect(`/auth/login?${new URLSearchParams({ next })}`);
  }
  const invitation=await db.invitation.findUnique({where:{tokenHash:sha256(token)}});
  if(!invitation||invitation.status!=="PENDING"||invitation.expiresAt<=new Date()||invitation.email!==user.email) return reply(false);
  const accepted = await db.$transaction(async tx => {
    if (!(await lockActiveAccount(tx, user.id))) return false;
    const organization = await tx.organization.findUnique({ where: { id: invitation.organizationId, deletedAt: null }, select: { type: true } });
    if (!organization || isOwnerRole(invitation.role) || !roleMatchesOrganization(invitation.role, organization.type)) return false;
    const where = { userId_organizationId: { userId: user.id, organizationId: invitation.organizationId } };
    const previous = await tx.organizationMembership.findUnique({ where });
    if (previous && (!previous.deletedAt || previous.deletedAt >= invitation.createdAt || isOwnerRole(previous.role))) return false;
    const now = new Date();
    const claim = await tx.invitation.updateMany({ where: { id: invitation.id, status: "PENDING", expiresAt: { gt: now } }, data: { status: "ACCEPTED", acceptedAt: now } });
    if (!claim.count) return false;
    const permissions = validPermissions(invitation.permissions);
    await tx.organizationMembership.upsert({ where, create: { userId: user.id, organizationId: invitation.organizationId, role: invitation.role, permissions },
      update: { role: invitation.role, status: "ACTIVE", permissions, deletedAt: null } });
    await tx.auditEvent.create({ data: { organizationId: invitation.organizationId, actorUserId: user.id, action: "INVITATION_ACCEPTED", entityType: "Invitation", entityId: invitation.id } });
    return true;
  });
  return reply(accepted);
}
