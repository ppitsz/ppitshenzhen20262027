import { relocateEvent, tidyAllEvents } from "@/lib/events/storage";
import { mediaError } from "@/lib/media/server";
import { HttpError, adminDb, requireAdmin } from "@/lib/tickets/server";

export const runtime = "nodejs";
export const maxDuration = 300; // moving a big event copies hundreds of files

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/*
 * Admins only.
 * { action: "relocate", yearId, eventId }: move one event's files into its folder (after a rename)
 * { action: "tidy" }: put every event's files in its folder (one-time clean-up of old flat uploads)
 * { action: "deleteViews", yearId, eventId? }: drop the private view counts of a deleted event, or of a whole term
 *   (eventViews is server-only in the Firestore rules, so the browser can't delete it)
 */

async function deleteViews(yearId, eventId) {
  const db = adminDb();
  const col = db.collection("eventViews");
  if (eventId) {
    await col.doc(`${yearId}_${eventId}`).delete();
    return { deleted: 1 };
  }
  const snap = await col.where("yearId", "==", yearId).get();
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return { deleted: snap.size };
}
export async function POST(request) {
  try {
    await requireAdmin(request);
    const body = await request.json().catch(() => null);
    if (body?.action === "tidy") return Response.json(await tidyAllEvents());
    if (body?.action === "deleteViews" && ID.test(body.yearId || "") && (body.eventId === undefined || ID.test(body.eventId))) {
      return Response.json(await deleteViews(body.yearId, body.eventId));
    }
    if (body?.action === "relocate" &&ID.test(body.yearId || "") && ID.test(body.eventId || "")) {
      return Response.json(await relocateEvent(body.yearId, body.eventId));
    }
    throw new HttpError(400, "Invalid request.");
  } catch (error) {
    return mediaError(error);
  }
}
