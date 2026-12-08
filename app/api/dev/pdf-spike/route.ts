// Temporary (docs/BACKLOG.md M5): delete this folder once the payslip PDF exists.
import { ForbiddenError, requireRole, UnauthenticatedError } from "@/server/auth";
import { renderSpikePdf } from "./document";

export async function GET() {
  try {
    await requireRole("HR");
  } catch (error) {
    if (error instanceof UnauthenticatedError) return new Response("Unauthorized", { status: 401 });
    if (error instanceof ForbiddenError) return new Response("Forbidden", { status: 403 });
    throw error;
  }
  return new Response(new Uint8Array(await renderSpikePdf()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="pdf-spike.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
