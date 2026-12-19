import { adminDb, HttpError } from "@/lib/tickets/server";
import { mediaBucket, mediaUrl, shortId } from "@/lib/media/server";
import { fileStem, uniqueFolderName } from "@/lib/slugify";

/*
 * Keeps each event's files in its own Storage folder:
 *   events/<yearId>/<Event-Folder>/<name>_<6 chars>.<ext>
 *   events/<yearId>/<Event-Folder>/thumbs/<same name>.webp  (photo thumbnails and video still frames; .jpg for older uploads)
 * Copies keep the original's metadata, including its immutable Cache-Control: the new path is a new URL.
 * The folder comes from the event title as typed ("harmoni party" → "harmoni-party") and is stored on
 * the event as `folder`. Moving = copy, switch the links in Firestore, then delete the old copies,
 * so the website never points at a missing file.
 */

const COPY_CONCURRENCY = 16;

const baseName = (path) => path.split("/").pop();
const stemOf = (name) => name.replace(/\.[^.]+$/, "");
const extOf = (name) => name.match(/\.[A-Za-z0-9]{1,16}$/)?.[0] || "";

function pathFromUrl(url) {
  if (typeof url !== "string" || !url.startsWith("/media/")) return null;
  try {
    return url.slice("/media/".length).split("/").map(decodeURIComponent).join("/");
  } catch {
    return null;
  }
}

async function pool(items, limit, worker) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  }));
}

async function copyIfExists(bucket, from, to) {
  try {
    await bucket.file(from).copy(bucket.file(to));
    return true;
  } catch (error) {
    if (Number(error.code) === 404) return false;
    throw error;
  }
}

/** Moves one event's uploaded files into events/<yearId>/<folder>/ (folder from its current title). */
export async function relocateEvent(yearId, eventId) {
  const yearRef = adminDb().collection("eventYears").doc(yearId);
  const ref = yearRef.collection("events").doc(eventId);
  const [snap, siblings] = await Promise.all([ref.get(), yearRef.collection("events").get()]);
  if (!snap.exists) throw new HttpError(404, "Event not found.");
  const data = snap.data();
  const folder = uniqueFolderName(
    data.title || "event",
    siblings.docs.filter((d) => d.id !== eventId).map((d) => d.data().folder)
  );
  const dir = `events/${yearId}/${folder}`;

  // plan: which files go where, and how each media item's links change
  const moves = []; // { from, to, mediaId, preview }
  const patches = new Map(); // mediaId → fields
  for (const m of data.media || []) {
    if (m.source !== "upload") continue;
    const main = m.storagePath || pathFromUrl(m.url);
    if (!main?.startsWith("events/")) continue;
    const patch = {};
    let stem = stemOf(baseName(main));

    if (main !== `${dir}/${baseName(main)}`) {
      // old flat uploads had random names: give them a readable one from the original file name
      const flat = main.split("/").length === 2;
      const name = flat ? `${fileStem(m.name || "file")}_${shortId()}${extOf(main)}` : baseName(main);
      const to = `${dir}/${name}`;
      moves.push({ from: main, to, mediaId: m.id, preview: !flat });
      stem = stemOf(name);
      patch.url = mediaUrl(to);
      if (m.storagePath) patch.storagePath = to;
    }
    if (m.thumbPath) {
      const to = `${dir}/thumbs/${stem}${extOf(m.thumbPath) || ".jpg"}`; // .jpg (older uploads) or .webp
      if (m.thumbPath !== to) {
        moves.push({ from: m.thumbPath, to, mediaId: m.id });
        patch.thumbPath = to;
        patch.thumbnail = mediaUrl(to);
      }
    }
    if (Object.keys(patch).length) patches.set(m.id, patch);
  }

  // 1. copy
  const bucket = mediaBucket();
  const failed = new Set();
  const copied = [];
  await pool(moves, COPY_CONCURRENCY, async (move) => {
    if (await copyIfExists(bucket, move.from, move.to)) {
      copied.push(move);
      // HEIC photos migrated from Cloudinary have a JPEG preview next to them
      if (move.preview) await copyIfExists(bucket, `${move.from}.display.jpg`, `${move.to}.display.jpg`);
    } else {
      failed.add(move.mediaId);
    }
  });

  // 2. switch the links (applied to the latest data, in case something changed meanwhile)
  await adminDb().runTransaction(async (tx) => {
    const fresh = await tx.get(ref);
    if (!fresh.exists) return;
    const media = (fresh.data().media || []).map((m) =>
      patches.has(m.id) && !failed.has(m.id) ? { ...m, ...patches.get(m.id) } : m
    );
    tx.update(ref, { folder, media });
  });

  // 3. remove the old copies
  await pool(copied.filter((m) => !failed.has(m.mediaId)), COPY_CONCURRENCY, async (move) => {
    await bucket.file(move.from).delete({ ignoreNotFound: true });
    if (move.preview) await bucket.file(`${move.from}.display.jpg`).delete({ ignoreNotFound: true });
  });
  // a failed item keeps its old links; delete what was copied for it
  await pool(copied.filter((m) => failed.has(m.mediaId)), COPY_CONCURRENCY, (move) =>
    bucket.file(move.to).delete({ ignoreNotFound: true })
  );

  return { folder, moved: copied.filter((m) => !failed.has(m.mediaId)).length, failed: failed.size };
}

/** Puts every event's files in its folder. Returns totals and the files still loose in events/. */
export async function tidyAllEvents() {
  const result = { events: 0, moved: 0, failed: 0, loose: 0 };
  for (const year of (await adminDb().collection("eventYears").get()).docs) {
    for (const event of (await year.ref.collection("events").get()).docs) {
      const r = await relocateEvent(year.id, event.id);
      result.events++;
      result.moved += r.moved;
      result.failed += r.failed;
    }
  }
  const [loose] = await mediaBucket().getFiles({ prefix: "events/", delimiter: "/", autoPaginate: true });
  result.loose = loose.length;
  return result;
}
