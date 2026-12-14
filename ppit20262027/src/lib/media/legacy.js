import { EVENTS_BY_YEAR } from "@/lib/events";

export const RECRUITMENT_TEMPLATE = "TEMPLATE_TES_TERTULIS_26_27.docx";

export function isGalleryFolder(folder) {
  if (typeof folder !== "string") return false;
  const [prefix, year, event, ...rest] = folder.split("/");
  return prefix === "events" && !rest.length && Object.hasOwn(EVENTS_BY_YEAR, year) &&
    EVENTS_BY_YEAR[year].some(({ slug }) => slug === event);
}
