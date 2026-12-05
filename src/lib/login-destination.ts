const id = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
const entityDestination = new RegExp(`^/(?:company/${id}(?:/accounting)?|office/${id})$`, "i");
const invitationDestination = /^\/api\/invitations\/accept\?token=[A-Za-z0-9_-]{43}$/;

export function loginDestination(next: string | string[] | undefined) {
  return typeof next === "string" && (entityDestination.test(next) || invitationDestination.test(next)) ? next : "/dashboard";
}
