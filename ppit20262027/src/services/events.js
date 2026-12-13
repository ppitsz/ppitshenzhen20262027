"use client";
import { useSyncExternalStore } from "react";
import { EVENTS_BY_YEAR } from "@/lib/events";

/*
 * Event documentation (photos + videos per event, grouped by year term).
 *
 * ⚠️ PREVIEW MODE — there is no database/storage yet.
 * Everything lives in memory in this browser tab and is lost on refresh.
 * Uploaded files are only shown through temporary object URLs.
 * When the new database is ready, replace the bodies of the functions in the
 * "API" section below (keep the same names/arguments) and the dashboard keeps working.
 *
 * Data shape (planned):
 *
 * year term {
 *   id:          string   ("2526" for 2025–2026)
 *   startYear:   number   (2025)
 *   label:       string   ("2025–2026")
 *   theme:       string   (optional cabinet name / tagline)
 *   status:      "draft" | "published"
 *   events:      event[]  (in display order)
 *   createdAt / updatedAt
 * }
 *
 * event {
 *   id, title, slug,
 *   date:        "YYYY-MM-DD" | ""
 *   location:    string
 *   description: string
 *   coverId:     media id used as the event's cover ("" = first photo)
 *   links:       { id, label, url }[]   (e.g. "Full photos (Google Drive)")
 *   status:      "draft" | "published"
 *   media:       media[]  (in display order)
 * }
 *
 * media {
 *   id,
 *   type:      "photo" | "video"
 *   source:    "upload" | "link"
 *   url:       file URL (upload) or the pasted link
 *   embedUrl:  iframe URL for linked videos (YouTube / Bilibili / Google Drive)
 *   thumbnail: preview image ("" if unknown) — for videos this is the poster frame shown in grids
 *   duration:  seconds (uploaded videos only, 0 if unknown)
 *   provider:  "upload" | "youtube" | "bilibili" | "drive" | "link"
 *   name, size, caption
 * }
 */

// ---------- helpers ----------

export const MAX_PHOTO_MB = 20;
export const MAX_VIDEO_MB = 100;

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function slugify(text = "") {
    return text
        .toString()
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
}

/** 2025 → { id: "2526", label: "2025–2026" } */
export function termFromStartYear(startYear) {
    const y = Number(startYear);
    return {
        id: `${String(y).slice(-2)}${String(y + 1).slice(-2)}`,
        startYear: y,
        label: `${y}–${y + 1}`,
    };
}

export function formatBytes(bytes = 0) {
    if (!bytes) return "";
    const units = ["B", "KB", "MB", "GB"];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) {
        n /= 1024;
        i++;
    }
    return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

export function formatEventDate(value) {
    if (!value) return "";
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

/** Turns a pasted video link into something embeddable. Returns null if it isn't a URL. */
export function parseVideoLink(raw = "") {
    let url;
    try {
        url = new URL(raw.trim());
    } catch {
        return null;
    }
    const host = url.hostname.replace(/^www\.|^m\./, "");

    // YouTube: watch?v=, youtu.be/, /shorts/, /embed/, /live/
    let yt = null;
    if (host === "youtu.be") yt = url.pathname.slice(1);
    else if (host.endsWith("youtube.com")) {
        yt = url.searchParams.get("v") || url.pathname.match(/\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] || null;
    }
    if (yt) {
        return {
            provider: "youtube",
            embedUrl: `https://www.youtube.com/embed/${yt}`,
            thumbnail: `https://img.youtube.com/vi/${yt}/hqdefault.jpg`,
        };
    }

    // Bilibili: /video/BVxxxx
    const bv = host.endsWith("bilibili.com") && url.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/)?.[1];
    if (bv) {
        return {
            provider: "bilibili",
            embedUrl: `https://player.bilibili.com/player.html?bvid=${bv}&autoplay=0`,
            thumbnail: "",
        };
    }

    // Google Drive: /file/d/<id>/...
    const drive = host === "drive.google.com" && url.pathname.match(/\/file\/d\/([^/]+)/)?.[1];
    if (drive) {
        return { provider: "drive", embedUrl: `https://drive.google.com/file/d/${drive}/preview`, thumbnail: "" };
    }

    return { provider: "link", embedUrl: "", thumbnail: "" };
}

export const PROVIDER_LABEL = {
    upload: "Uploaded",
    youtube: "YouTube",
    bilibili: "Bilibili",
    drive: "Google Drive",
    link: "Link",
};

export function eventCover(event) {
    const photos = event.media.filter((m) => m.type === "photo" || m.thumbnail);
    const chosen = event.media.find((m) => m.id === event.coverId);
    const m = chosen || photos[0];
    if (!m) return "";
    return m.type === "photo" ? m.url : m.thumbnail;
}

export function countMedia(list = []) {
    return {
        photos: list.filter((m) => m.type === "photo").length,
        videos: list.filter((m) => m.type === "video").length,
    };
}

export function yearStats(year) {
    const all = year.events.flatMap((e) => e.media);
    return { events: year.events.length, ...countMedia(all) };
}

// ---------- in-memory store (preview only) ----------

function newEvent(fields = {}) {
    const title = fields.title || "Untitled event";
    return {
        id: uid(),
        title,
        slug: slugify(title),
        date: "",
        location: "",
        description: "",
        coverId: "",
        links: [],
        status: "draft",
        media: [],
        ...fields,
    };
}

function seed() {
    // example data so the design can be reviewed: last year's events, without media
    return Object.entries(EVENTS_BY_YEAR).map(([id, events]) => {
        const startYear = 2000 + Number(id.slice(0, 2));
        return {
            ...termFromStartYear(startYear),
            id,
            theme: "",
            status: "draft",
            createdAt: Date.now(),
            updatedAt: Date.now(),
            events: events.map((e) =>
                newEvent({
                    title: e.title,
                    slug: e.slug.toLowerCase(),
                    description: e.description,
                    links: [e.downloadLink, e.secondDownloadLink, e.thirdDownloadLink]
                        .filter(Boolean)
                        .map((url, i) => ({ id: uid(), label: `Full photos${i ? ` (part ${i + 1})` : ""}`, url })),
                })
            ),
        };
    });
}

let state = { years: seed() };
const listeners = new Set();

function commit(next) {
    state = next;
    listeners.forEach((l) => l());
}

function updateYearState(yearId, fn) {
    commit({
        years: state.years.map((y) => (y.id === yearId ? { ...fn(y), updatedAt: Date.now() } : y)),
    });
}

function updateEventState(yearId, eventId, fn) {
    updateYearState(yearId, (y) => ({ ...y, events: y.events.map((e) => (e.id === eventId ? fn(e) : e)) }));
}

function move(list, index, delta) {
    const to = index + delta;
    if (to < 0 || to >= list.length) return list;
    const copy = [...list];
    [copy[index], copy[to]] = [copy[to], copy[index]];
    return copy;
}

const sortYears = (years) => [...years].sort((a, b) => b.startYear - a.startYear);

// ---------- React hooks ----------

const subscribe = (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
};

export function useEventYears() {
    return useSyncExternalStore(subscribe, () => state.years, () => state.years);
}

export function useEventYear(yearId) {
    const years = useEventYears();
    return years.find((y) => y.id === yearId) || null;
}

// ---------- API (swap these for real database calls later) ----------

export async function createYear({ startYear, theme = "" }) {
    const term = termFromStartYear(startYear);
    if (state.years.some((y) => y.id === term.id)) {
        throw new Error(`The ${term.label} term already exists.`);
    }
    const year = { ...term, theme: theme.trim(), status: "draft", events: [], createdAt: Date.now(), updatedAt: Date.now() };
    commit({ years: sortYears([...state.years, year]) });
    return year;
}

export async function updateYear(yearId, fields) {
    updateYearState(yearId, (y) => ({ ...y, ...fields }));
}

export async function deleteYear(yearId) {
    const year = state.years.find((y) => y.id === yearId);
    year?.events.forEach((e) => e.media.forEach(revokeIfLocal));
    commit({ years: state.years.filter((y) => y.id !== yearId) });
}

export async function addEvent(yearId, fields) {
    const event = newEvent(fields);
    updateYearState(yearId, (y) => ({ ...y, events: [...y.events, event] }));
    return event;
}

export async function updateEvent(yearId, eventId, fields) {
    updateEventState(yearId, eventId, (e) => ({ ...e, ...fields }));
}

export async function deleteEvent(yearId, eventId) {
    const year = state.years.find((y) => y.id === yearId);
    year?.events.find((e) => e.id === eventId)?.media.forEach(revokeIfLocal);
    updateYearState(yearId, (y) => ({ ...y, events: y.events.filter((e) => e.id !== eventId) }));
}

export async function moveEvent(yearId, eventId, delta) {
    updateYearState(yearId, (y) => ({ ...y, events: move(y.events, y.events.findIndex((e) => e.id === eventId), delta) }));
}

/**
 * "Uploads" photo/video files. In preview mode the files are only kept in memory.
 * onProgress(fileIndex, percent) is called so the UI can show progress bars.
 */
export async function uploadMedia(yearId, eventId, files, onProgress) {
    const added = [];
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const type = file.type.startsWith("video/") ? "video" : "photo";
        // fake progress so the upload UI can be reviewed
        for (const p of [20, 55, 85, 100]) {
            await new Promise((r) => setTimeout(r, 120));
            onProgress?.(i, p);
        }
        const url = URL.createObjectURL(file);
        // videos get a poster image (a still frame), so the grid never has to load the video itself
        const poster = type === "video" ? await makeVideoPoster(url) : null;
        added.push({
            id: uid(),
            type,
            source: "upload",
            provider: "upload",
            url,
            embedUrl: "",
            thumbnail: type === "photo" ? url : poster?.url || "",
            duration: poster?.duration || 0,
            name: file.name,
            size: file.size,
            caption: "",
        });
    }
    updateEventState(yearId, eventId, (e) => ({ ...e, media: [...e.media, ...added] }));
    return added;
}

export async function addVideoLink(yearId, eventId, rawUrl, caption = "") {
    const parsed = parseVideoLink(rawUrl);
    if (!parsed) throw new Error("That doesn't look like a valid link.");
    const item = {
        id: uid(),
        type: "video",
        source: "link",
        url: rawUrl.trim(),
        name: "",
        size: 0,
        caption: caption.trim(),
        ...parsed,
    };
    updateEventState(yearId, eventId, (e) => ({ ...e, media: [...e.media, item] }));
    return item;
}

export async function updateMedia(yearId, eventId, mediaId, fields) {
    updateEventState(yearId, eventId, (e) => ({
        ...e,
        media: e.media.map((m) => (m.id === mediaId ? { ...m, ...fields } : m)),
    }));
}

export async function deleteMedia(yearId, eventId, mediaIds) {
    const ids = new Set(mediaIds);
    updateEventState(yearId, eventId, (e) => {
        e.media.filter((m) => ids.has(m.id)).forEach(revokeIfLocal);
        return { ...e, coverId: ids.has(e.coverId) ? "" : e.coverId, media: e.media.filter((m) => !ids.has(m.id)) };
    });
}

export async function moveMedia(yearId, eventId, mediaId, delta) {
    updateEventState(yearId, eventId, (e) => ({ ...e, media: move(e.media, e.media.findIndex((m) => m.id === mediaId), delta) }));
}

function revokeIfLocal(m) {
    if (m.source !== "upload") return;
    if (m.url?.startsWith("blob:")) URL.revokeObjectURL(m.url);
    if (m.thumbnail !== m.url && m.thumbnail?.startsWith("blob:")) URL.revokeObjectURL(m.thumbnail);
}

/**
 * Grabs a still frame (~1s in, or 10% for very short clips) from a video and returns it as a JPEG.
 * With Cloudinary this step isn't needed: it can serve a poster for any uploaded video by changing the
 * file extension of the video URL to .jpg (e.g. .../video/upload/so_1/event-clip.jpg).
 * Resolves to null if the browser can't read the video (the tile then shows a placeholder).
 */
export function makeVideoPoster(videoUrl, maxWidth = 640) {
    return new Promise((resolve) => {
        const video = document.createElement("video");
        video.muted = true;
        video.playsInline = true;
        video.preload = "auto";
        video.src = videoUrl;

        const done = (result) => {
            clearTimeout(timer);
            video.removeAttribute("src");
            video.load();
            resolve(result);
        };
        const timer = setTimeout(() => done(null), 10000);

        video.onerror = () => done(null);
        video.onloadedmetadata = () => {
            const d = video.duration;
            video.currentTime = Number.isFinite(d) ? Math.min(1, d * 0.1) : 0;
        };
        video.onseeked = () => {
            const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round((video.videoWidth || maxWidth) * scale);
            canvas.height = Math.round((video.videoHeight || maxWidth * 0.5625) * scale);
            try {
                canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
                canvas.toBlob(
                    (blob) => done(blob ? { url: URL.createObjectURL(blob), duration: video.duration || 0 } : null),
                    "image/jpeg",
                    0.8
                );
            } catch {
                done(null);
            }
        };
    });
}

/** 75 → "1:15" */
export function formatDuration(seconds = 0) {
    if (!seconds || !Number.isFinite(seconds)) return "";
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
