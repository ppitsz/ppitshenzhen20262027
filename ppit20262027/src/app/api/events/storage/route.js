import { relocateEvent, tidyAllEvents } from "@/lib/events/storage";
import { mediaError } from "@/lib/media/server";
import { HttpError, requireAdmin } from "@/lib/tickets/server";

export const runtime = "nodejs";
export const maxDuration = 300; // moving a big event copies hundreds of files

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/*
 * Admins only.
 * { action: "relocate", yearId, eventId }: move one event's files into its folder (after a rename)
 * { action: "tidy" }: put every event's files in its folder (one-time clean-up of old flat uploads)
 */
export async function POST(request) {
  try {
    await requireAdmin(request);
    const body = await request.json().catch(() => null);
    if (body?.action === "tidy") return Response.json(await tidyAllEvents());
    if (body?.action === "relocate" && ID.test(body.yearId || "") && ID.test(body.eventId || "")) {
      return Response.json(await relocateEvent(body.yearId, body.eventId));
    }
    throw new HttpError(400, "Invalid request.");
  } catch (error) {
    return mediaError(error);
  }
}
