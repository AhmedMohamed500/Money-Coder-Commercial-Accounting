import { destroySession } from "@/lib/auth";
import { accountRedirect } from "@/lib/request-security";

export async function POST() {
  await destroySession();
  return accountRedirect("/", 303);
}
