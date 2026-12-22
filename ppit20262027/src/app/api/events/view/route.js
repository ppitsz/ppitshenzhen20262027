import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/tickets/server";

export const runtime = "nodejs";

/*
 * Counts one view of a photo/video of a published event:
 * eventViews/{yearId}_{eventId} = { yearId, eventId, total, media: { [mediaId]: count } }.
 * The browser sends each item at most once per visit (sessionStorage), so this only checks that the
 * item really belongs to a published event. That check is cached for a few minutes to save reads.
 */

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const CACHE_MS = 5 * 60 * 1000;
const known = new Map(); // "yearId/eventId" → { ids: Set<mediaId>, expires }

async function publishedMediaIds(db, yearId, eventId) {
  const key = `${yearId}/${eventId}`;
  const hit = known.get(key);
  if (hit && hit.expires > Date.now()) return hit.ids;
  const [year, event] = await Promise.all([
    db.collection("eventYears").doc(yearId).get(),
    db.collection("eventYears").doc(yearId).collection("events").doc(eventId).get(),
  ]);
  const published = year.data()?.status === "published" && event.data()?.status === "published";
  const ids = new Set(published ? (event.data().media || []).map((m) => m.id) : []);
  if (known.size > 500) known.clear();
  known.set(key, { ids, expires: Date.now() + CACHE_MS });
  return ids;
}

export async function POST(request) {
  let body;
  try {
    const text = await request.text();
    if (text.length > 512) throw new Error();
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  const { yearId, eventId, mediaId } = body || {};
  if (![yearId, eventId, mediaId].every((v) => typeof v === "string" && ID.test(v))) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const db = adminDb();
    if (!(await publishedMediaIds(db, yearId, eventId)).has(mediaId)) {
      return Response.json({ error: "Not found." }, { status: 404 });
    }
    await db.collection("eventViews").doc(`${yearId}_${eventId}`).set(
      {
        yearId,
        eventId,
        total: FieldValue.increment(1),
        media: { [mediaId]: FieldValue.increment(1) },
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Counting an event view failed", error?.code);
    return Response.json({ error: "Try again later." }, { status: 503 });
  }
}
