import { EVENTS_BY_YEAR } from "@/lib/events";
import { listWholeGallery, mediaError } from "@/lib/media/server";
import { requireAdmin } from "@/lib/tickets/server";

export const runtime = "nodejs";

/* The events of the old hardcoded pages with their migrated photos, for the one-time dashboard import. */
export async function GET(request) {
  try {
    await requireAdmin(request);
    const years = await Promise.all(
      Object.entries(EVENTS_BY_YEAR).map(async ([id, events]) => ({
        id,
        events: await Promise.all(
          events.map(async (event) => ({
            title: event.title,
            slug: event.slug,
            description: event.description,
            links: [event.downloadLink, event.secondDownloadLink, event.thirdDownloadLink].filter(Boolean),
            photos: await listWholeGallery(`events/${id}/${event.slug}`),
          }))
        ),
      }))
    );
    return Response.json({ years }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return mediaError(error);
  }
}
