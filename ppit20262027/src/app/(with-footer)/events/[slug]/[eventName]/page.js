import { redirect } from "next/navigation";
import { slugify } from "@/lib/slugify";

/* Old event gallery links (/events/2526/Welcoming-Party) now open the Events tab of /news. */
export default async function OldEventPage({ params }) {
  const { slug, eventName } = await params;
  const query = new URLSearchParams({ tab: "events" });
  if (/^\d{4}$/.test(slug)) query.set("year", slug);
  const event = slugify(eventName);
  if (event) query.set("event", event);
  redirect(`/news?${query}`);
}
