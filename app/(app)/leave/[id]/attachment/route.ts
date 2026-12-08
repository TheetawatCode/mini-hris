import { ForbiddenError, UnauthenticatedError, requireUser } from "@/server/auth";
import { getDb } from "@/server/db/client";
import { NotFoundError } from "@/server/services/errors";
import { attachmentResponse, getLeaveAttachment } from "@/server/services/leave";

/**
 * Downloads a leave attachment. Always `Content-Disposition: attachment` with `nosniff`: the file is
 * never rendered by the browser, whatever it contains.
 */
export async function GET(_request: Request, ctx: RouteContext<"/leave/[id]/attachment">) {
  try {
    const actor = await requireUser();
    const { id } = await ctx.params;
    return attachmentResponse(await getLeaveAttachment(getDb(), actor, id));
  } catch (error) {
    if (error instanceof UnauthenticatedError) return new Response("Unauthorized", { status: 401 });
    if (error instanceof ForbiddenError) return new Response("Forbidden", { status: 403 });
    if (error instanceof NotFoundError) return new Response("Not found", { status: 404 });
    throw error;
  }
}
