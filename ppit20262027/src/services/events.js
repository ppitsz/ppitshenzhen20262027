"use client";
import { useSyncExternalStore } from "react";
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    onSnapshot,
    query,
    runTransaction,
    serverTimestamp,
    setDoc,
    updateDoc,
    where,
    writeBatch,
} from "firebase/firestore";
import { getStorage, ref as storageRef, uploadBytesResumable } from "firebase/storage";
import { auth, db } from "../lib/firebase";
import { EVENTS_BY_YEAR } from "../lib/events";
import { fileStem, slugify, uniqueFolderName } from "../lib/slugify";
import { adminFetch } from "./adminApi";
import { deleteEventFiles, uploadMedia as uploadToStorage } from "./media";

/*
 * Event documentation (photos + video links per event, grouped by year term).
 * Managed in /ctrlpanel/events-dashboard, shown on the Events tab of /news.
 *
 * Firestore:
 *
 * eventYears/{yearId}                         yearId: "2526" for 2025–2026
 * {
 *   startYear:   number   (2025)
 *   label:       string   ("2025–2026")
 *   theme:       string   (optional cabinet name / tagline)
 *   status:      "draft" | "published"
 *   createdAt / updatedAt / createdBy / updatedBy
 * }
 *
 * eventYears/{yearId}/events/{eventId}
 * {
 *   title, slug  (slug is unique within the year: /news?tab=events&year=<yearId>&event=<slug>)
 *   folder:      Storage folder of its files, from the title: events/<yearId>/<folder>/ (renaming moves it)
 *   order:       number   (display order in the year)
 *   date:        "YYYY-MM-DD" | ""
 *   location:    string
 *   description: string
 *   coverId:     media id used as the event's cover ("" = first photo)
 *   links:       { id, label, url }[]   (e.g. "Full photos (Google Drive)")
 *   status:      "draft" | "published"
 *   media:       media[]  (in display order)
 *   createdAt / updatedAt / createdBy / updatedBy
 * }
 *
 * media {
 *   id,
 *   type:        "photo" | "video"
 *   source:      "upload" (file in Firebase Storage) | "link" (video link)
 *   provider:    "upload" | "youtube" | "bilibili" | "drive" | "link"
 *   url:         /media/events/<yearId>/<folder>/<file> (photo: 2048 px WebP, or video up to 50 MB) or the pasted link
 *   storagePath: events/<yearId>/<folder>/<file>   (files uploaded here; deleted with the item)
 *   thumbnail:   small preview image ("" if unknown); for uploaded videos a still frame
 *   duration:    seconds (uploaded videos, 0 if unknown)
 *   thumbPath:   events/<yearId>/<folder>/thumbs/<file>   (the thumbnail's storage path, if it has its own file; 450 px WebP)
 *   embedUrl:    iframe URL for linked videos (YouTube / Bilibili / Google Drive)
 *   width, height (photos, 0 if unknown), name, size, caption
 *   legacy:      true for photos imported from the old /events pages (events/<year>/<event>/…, never deleted here)
 *   originalUrl: imported photos given previews later (makeMissingPreviews): the original file, kept as it was
 * }
 *
 * eventViews/{yearId}_{eventId}               private (admins read); written only by /api/events/view (one view per item per visit)
 * { yearId, eventId, total: number, media: { [mediaId]: number }, updatedAt }
 *
 * Photos (up to 15 MB as picked) are turned into two WebP files in the browser, in a Web Worker, and uploaded
 * straight to Firebase Storage (storage.rules: admins only, image/webp only, size-capped):
 *   full:  2048 px longest edge, quality 0.85 (~400–800 KB, at most 1.5 MB), shown in the lightbox
 *   thumb:  450 px longest edge, quality 0.72 (~30–60 KB, at most 150 KB), shown in grids
 * Both are stored with Cache-Control "public, max-age=31536000, immutable": a file's name never gets reused
 * (renaming an event moves its files to new paths), so browsers and the CDN can keep them for a year.
 * Full-resolution photos belong in the event's download links (Drive / OneDrive).
 * Videos up to 50 MB go through the server upload as they are; longer ones are added as YouTube / Bilibili / Drive links.
 */

export const YEARS_COLLECTION = "eventYears";
export const VIEWS_COLLECTION = "eventViews";
const STORAGE_FOLDER = "events";

export const MAX_PHOTO_MB = 15;
export const MAX_VIDEO_MB = 50;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
const UPLOAD_CONCURRENCY = 3;

// Keep in step with storage.rules (1.5 MB full / 150 KB thumb). maxSizeMB is the compressor's target, a little under the cap.
const PHOTO_VARIANTS = {
    full: { maxWidthOrHeight: 2048, initialQuality: 0.85, maxSizeMB: 1.4, limit: 1.5 * 1024 * 1024 },
    thumb: { maxWidthOrHeight: 450, initialQuality: 0.72, maxSizeMB: 0.14, limit: 150 * 1024 },
};
const MEDIA_SCHEMA = "ppitsz-website-media-v1"; // the /media route only serves files that carry it
const IMMUTABLE = "public, max-age=31536000, immutable";

// ---------- helpers ----------

export { slugify };

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const editor = () => auth.currentUser?.email || null;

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

/** 75 → "1:15" */
export function formatDuration(seconds = 0) {
    if (!seconds || !Number.isFinite(seconds)) return "";
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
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
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.replace(/^www\.|^m\./, "");

    // YouTube: watch?v=, youtu.be/, /shorts/, /embed/, /live/
    let yt = null;
    if (host === "youtu.be") yt = url.pathname.slice(1);
    else if (host.endsWith("youtube.com")) {
        yt = url.searchParams.get("v") || url.pathname.match(/\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] || null;
    }
    if (yt && /^[\w-]{6,20}$/.test(yt)) {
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
    const drive = host === "drive.google.com" && url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1];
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

/** Small preview image of a media item ("" for videos without one). */
export function mediaThumb(m) {
    return m.thumbnail || (m.type === "photo" ? m.url : "");
}

/** The event's cover image; { thumb: true } gives the small version. */
export function eventCover(event, { thumb = false } = {}) {
    const media = event.media || [];
    const m = media.find((x) => x.id === event.coverId) || media.find((x) => x.type === "photo" || x.thumbnail);
    if (!m) return "";
    return thumb || m.type !== "photo" ? mediaThumb(m) : m.url;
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

// ---------- Firestore shapes ----------

const yearRef = (yearId) => doc(db, YEARS_COLLECTION, yearId);
const eventsCol = (yearId) => collection(db, YEARS_COLLECTION, yearId, "events");
const eventRef = (yearId, eventId) => doc(db, YEARS_COLLECTION, yearId, "events", eventId);

function normalizeYear(id, data) {
    const startYear = Number(data.startYear) || 2000 + Number(id.slice(0, 2));
    return {
        ...termFromStartYear(startYear),
        theme: "",
        status: "draft",
        ...data,
        id,
    };
}

function normalizeEvent(id, data) {
    return {
        title: "Untitled event",
        slug: "",
        order: 0,
        date: "",
        location: "",
        description: "",
        coverId: "",
        links: [],
        status: "draft",
        media: [],
        ...data,
        id,
    };
}

const byOrder = (a, b) => a.order - b.order || a.title.localeCompare(b.title);
const byStartYearDesc = (a, b) => b.startYear - a.startYear;

/** Storage files of media items that were uploaded through this dashboard. */
function storagePaths(media = []) {
    return media.flatMap((m) => (m.legacy ? [] : [m.storagePath, m.thumbPath])).filter((p) => typeof p === "string" && p.startsWith(`${STORAGE_FOLDER}/`));
}

// Files are removed after the Firestore write, so the website never points at a deleted file.
// A failed delete only leaves an unused file behind.
async function removeFiles(paths) {
    try {
        await deleteEventFiles(paths);
    } catch (err) {
        console.warn("Could not delete event files from storage:", err);
    }
}

async function uniqueSlug(yearId, title, excludeId = null) {
    const base = slugify(title) || "event";
    const snap = await getDocs(eventsCol(yearId));
    const taken = new Set(snap.docs.filter((d) => d.id !== excludeId).map((d) => d.data().slug));
    if (!taken.has(base)) return base;
    let i = 2;
    while (taken.has(`${base}-${i}`)) i++;
    return `${base}-${i}`;
}

// ---------- admin: live store shared by the dashboard pages ----------

const LOADING = { years: null, error: null };
let adminState = LOADING;
const listeners = new Set();
let stopStore = null;
let stopTimer = null;

function setAdminState(next) {
    adminState = next;
    listeners.forEach((l) => l());
}

function startAdminStore() {
    let cancelled = false;
    let yearDocs = null;
    const eventsByYear = new Map();
    const eventUnsubs = new Map();
    let unsubYears = () => {};

    const emit = () => {
        if (!yearDocs || yearDocs.some((y) => !eventsByYear.has(y.id))) return;
        setAdminState({
            years: yearDocs.map((y) => ({ ...y, events: eventsByYear.get(y.id) })).sort(byStartYearDesc),
            error: null,
        });
    };
    const fail = (err) => {
        console.error("Error loading events:", err);
        setAdminState({ years: adminState.years || [], error: err });
    };

    // wait for the signed-in admin, otherwise the first read is denied
    auth.authStateReady().then(() => {
        if (cancelled) return;
        unsubYears = onSnapshot(
            collection(db, YEARS_COLLECTION),
            (snap) => {
                yearDocs = snap.docs.map((d) => normalizeYear(d.id, d.data()));
                const ids = new Set(yearDocs.map((y) => y.id));
                for (const [id, unsub] of eventUnsubs) {
                    if (!ids.has(id)) {
                        unsub();
                        eventUnsubs.delete(id);
                        eventsByYear.delete(id);
                    }
                }
                for (const y of yearDocs) {
                    if (eventUnsubs.has(y.id)) continue;
                    eventUnsubs.set(
                        y.id,
                        onSnapshot(
                            eventsCol(y.id),
                            (s) => {
                                eventsByYear.set(y.id, s.docs.map((d) => normalizeEvent(d.id, d.data())).sort(byOrder));
                                emit();
                            },
                            fail
                        )
                    );
                }
                emit();
            },
            fail
        );
    });

    return () => {
        cancelled = true;
        unsubYears();
        eventUnsubs.forEach((unsub) => unsub());
        adminState = LOADING;
    };
}

function subscribeAdmin(listener) {
    listeners.add(listener);
    clearTimeout(stopTimer);
    if (!stopStore) stopStore = startAdminStore();
    return () => {
        listeners.delete(listener);
        // keep listening for a moment, so moving between dashboard pages doesn't reload everything
        if (!listeners.size) {
            stopTimer = setTimeout(() => {
                if (listeners.size) return;
                stopStore?.();
                stopStore = null;
            }, 30_000);
        }
    };
}

/** { years, error }: years is null while loading, newest term first, each with its events in order. */
export function useEventYears() {
    return useSyncExternalStore(subscribeAdmin, () => adminState, () => LOADING);
}

/** { year, error }: year is undefined while loading and null if it doesn't exist. */
export function useEventYear(yearId) {
    const { years, error } = useEventYears();
    return { year: years ? years.find((y) => y.id === yearId) || null : undefined, error };
}

// ---------- admin: year terms ----------

export async function createYear({ startYear, theme = "" }) {
    const term = termFromStartYear(startYear);
    await runTransaction(db, async (tx) => {
        if ((await tx.get(yearRef(term.id))).exists()) throw new Error(`The ${term.label} term already exists.`);
        tx.set(yearRef(term.id), {
            startYear: term.startYear,
            label: term.label,
            theme: theme.trim(),
            status: "draft",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: editor(),
            updatedBy: editor(),
        });
    });
    return term;
}

export async function updateYear(yearId, { theme, status }) {
    const patch = {};
    if (theme !== undefined) patch.theme = theme.trim();
    if (status !== undefined) patch.status = status === "published" ? "published" : "draft";
    await updateDoc(yearRef(yearId), { ...patch, updatedAt: serverTimestamp(), updatedBy: editor() });
}

export async function deleteYear(yearId) {
    const snap = await getDocs(eventsCol(yearId));
    const paths = snap.docs.flatMap((d) => storagePaths(d.data().media));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(yearRef(yearId));
    await batch.commit();
    await removeViews({ yearId });
    await removeFiles(paths);
}

// View counts are server-only in the Firestore rules, so the admin API removes them.
// Like files, a failed clean-up only leaves an unused counter behind.
async function removeViews(body) {
    try {
        await storageRequest({ action: "deleteViews", ...body });
    } catch (err) {
        console.warn("Could not delete event view counts:", err);
    }
}

// ---------- admin: events ----------

export async function addEvent(yearId, { title = "", date = "", location = "" } = {}) {
    const cleanTitle = title.trim() || "Untitled event";
    const snap = await getDocs(eventsCol(yearId));
    const order = Math.max(0, ...snap.docs.map((d) => Number(d.data().order) || 0)) + 1;
    const ref = doc(eventsCol(yearId));
    await setDoc(ref, {
        title: cleanTitle,
        slug: await uniqueSlug(yearId, cleanTitle),
        folder: uniqueFolderName(cleanTitle, snap.docs.map((d) => d.data().folder)),
        order,
        date,
        location: location.trim(),
        description: "",
        coverId: "",
        links: [],
        status: "draft",
        media: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: editor(),
        updatedBy: editor(),
    });
    return { id: ref.id };
}

const EVENT_FIELDS = ["title", "date", "location", "description", "links", "status", "coverId"];

export async function updateEvent(yearId, eventId, fields) {
    const patch = Object.fromEntries(Object.entries(fields).filter(([k, v]) => EVENT_FIELDS.includes(k) && v !== undefined));
    if (patch.status !== undefined) patch.status = patch.status === "published" ? "published" : "draft";
    let renamed = false;
    if (patch.title !== undefined) {
        patch.title = patch.title.trim() || "Untitled event";
        patch.slug = await uniqueSlug(yearId, patch.title, eventId);
        renamed = (await getDoc(eventRef(yearId, eventId))).data()?.title !== patch.title;
    }
    await updateDoc(eventRef(yearId, eventId), { ...patch, updatedAt: serverTimestamp(), updatedBy: editor() });
    // the event's Storage folder follows its name
    if (renamed) await storageRequest({ action: "relocate", yearId, eventId });
}

async function storageRequest(body) {
    const response = await adminFetch("/api/events/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not reorganise the event's files.");
    return data;
}

/** One-time clean-up: moves every event's files into events/<yearId>/<folder>/. */
export function tidyStorage() {
    return storageRequest({ action: "tidy" });
}

/** True while some event still has files outside its folder (uploads from before folders existed). */
export function needsTidy(years = []) {
    return years.some((y) =>
        y.events.some((e) =>
            e.media.some((m) => m.source === "upload" && !m.legacy && (!e.folder || /^events\/[^/]+$/.test(m.storagePath || "")))
        )
    );
}

/** The event's Storage folder ("2627/harmoni-party"), given one if it has none yet. */
async function eventFolderPath(yearId, eventId) {
    const snap = await getDoc(eventRef(yearId, eventId));
    if (!snap.exists()) throw new Error("This event was deleted.");
    let folder = snap.data().folder;
    if (!folder) {
        const siblings = await getDocs(eventsCol(yearId));
        folder = uniqueFolderName(snap.data().title || "event", siblings.docs.filter((d) => d.id !== eventId).map((d) => d.data().folder));
        await updateDoc(snap.ref, { folder });
    }
    return `${yearId}/${folder}`;
}

export async function deleteEvent(yearId, eventId) {
    const snap = await getDoc(eventRef(yearId, eventId));
    if (!snap.exists()) return;
    await deleteDoc(snap.ref);
    await removeViews({ yearId, eventId });
    await removeFiles(storagePaths(snap.data().media));
}

export async function moveEvent(yearId, eventId, delta) {
    const snap = await getDocs(eventsCol(yearId));
    const list = snap.docs.map((d) => normalizeEvent(d.id, d.data())).sort(byOrder);
    const from = list.findIndex((e) => e.id === eventId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    const batch = writeBatch(db);
    list.forEach((e, i) => {
        if (e.order !== i + 1) batch.update(eventRef(yearId, e.id), { order: i + 1 });
    });
    await batch.commit();
}

// ---------- admin: media ----------

/** Read-modify-write of one event, safe when two admins edit at the same time. fn returns the fields to change. */
function changeEvent(yearId, eventId, fn) {
    return runTransaction(db, async (tx) => {
        const snap = await tx.get(eventRef(yearId, eventId));
        if (!snap.exists()) throw new Error("This event was deleted.");
        const result = fn(normalizeEvent(snap.id, snap.data()));
        tx.update(snap.ref, { ...result.patch, updatedAt: serverTimestamp(), updatedBy: editor() });
        return result;
    });
}

const NO_WEBP = "this browser can't save WebP images (Safari can't). Upload photos from Chrome, Edge or Firefox";

let compressorPromise = null;
/** browser-image-compression, loaded on first use; its Web Worker script is served from this site (jsDelivr is unreliable in China). */
function compressor() {
    compressorPromise ||= import("browser-image-compression").then((m) => m.default);
    return compressorPromise;
}

/** One WebP variant ("full" or "thumb") of a photo, made in a Web Worker so the page stays responsive. */
async function toWebp(source, variant, name, onProgress) {
    const { limit, ...options } = PHOTO_VARIANTS[variant];
    const imageCompression = await compressor();
    let out;
    try {
        out = await imageCompression(source, {
            ...options,
            fileType: "image/webp",
            useWebWorker: true,
            libURL: new URL("/vendor/browser-image-compression.js", window.location.origin).href,
            onProgress: (p) => onProgress?.(p / 100),
        });
    } catch {
        throw new Error("this image can't be read here (for HEIC photos, export them as JPEG first)");
    }
    if (out.type !== "image/webp") throw new Error(NO_WEBP);
    if (out.size > limit) throw new Error("this photo couldn't be compressed enough; try a smaller one");
    return new File([out], name, { type: "image/webp" });
}

/** Pixel size of a picture, or zeros if the browser can't tell. */
async function imageSize(blob) {
    try {
        const bitmap = await createImageBitmap(blob);
        const size = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return size;
    } catch {
        return { width: 0, height: 0 };
    }
}

const SHORT_ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
/** 6 random lowercase letters/digits, like the server's file names (…_k3x9qa.webp). */
const shortId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => SHORT_ID_CHARS[b % 36]).join("");
const mediaUrl = (path) => "/media/" + path.split("/").map(encodeURIComponent).join("/");

/**
 * Uploads a WebP straight from the browser to Firebase Storage (storage.rules check admin, type, size and path).
 * It carries the same metadata as server uploads, so the /media route serves it.
 */
function uploadWebp(file, path, original, onProgress) {
    return new Promise((resolve, reject) => {
        const task = uploadBytesResumable(storageRef(getStorage(auth.app), path), file, {
            contentType: "image/webp",
            cacheControl: IMMUTABLE,
            customMetadata: {
                schema: MEDIA_SCHEMA,
                uid: auth.currentUser?.uid || "",
                original: Array.from(original.name || "file").slice(0, 180).join(""),
                originalType: original.type || "image/webp",
                id: crypto.randomUUID(),
            },
        });
        task.on(
            "state_changed",
            (s) => onProgress?.(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0),
            (err) =>
                reject(
                    err?.code === "storage/unauthorized"
                        ? new Error("Storage refused the file (admins only, WebP within the size limits)")
                        : err
                ),
            () => resolve({ path, url: mediaUrl(path) })
        );
    });
}

async function runPool(items, limit, worker) {
    let next = 0;
    const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const i = next++;
            await worker(items[i], i);
        }
    });
    await Promise.all(lanes);
}

/**
 * A still frame (~1 s in, or 10% for very short clips) as a 450 px WebP thumbnail, plus the duration.
 * Resolves to null if this browser can't play the video.
 */
function videoPoster(file, maxEdge = PHOTO_VARIANTS.thumb.maxWidthOrHeight) {
    return new Promise((resolve) => {
        const src = URL.createObjectURL(file);
        const video = document.createElement("video");
        video.muted = true;
        video.playsInline = true;
        video.preload = "auto";

        const done = (result) => {
            clearTimeout(timer);
            video.removeAttribute("src");
            video.load();
            URL.revokeObjectURL(src);
            resolve(result);
        };
        const timer = setTimeout(() => done(null), 15000);

        video.onerror = () => done(null);
        video.onloadedmetadata = () => {
            const d = video.duration;
            video.currentTime = Number.isFinite(d) ? Math.min(1, d * 0.1) : 0;
        };
        video.onseeked = () => {
            if (!video.videoWidth) return done(null); // audio only, or a codec without a picture
            const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            try {
                canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
                const stem = file.name.replace(/\.[^.]+$/, "") || "video";
                canvas.toBlob(
                    (blob) =>
                        done(
                            blob
                                ? {
                                      // blob.type is image/png where the browser can't encode WebP; uploadVideo checks it
                                      poster: new File([blob], `${stem}-poster.webp`, { type: blob.type }),
                                      duration: Number.isFinite(video.duration) ? video.duration : 0,
                                      width: video.videoWidth,
                                      height: video.videoHeight,
                                  }
                                : null
                        ),
                    "image/webp",
                    PHOTO_VARIANTS.thumb.initialQuality
                );
            } catch {
                done(null);
            }
        };
        video.src = src;
    });
}

const stemOfPath = (path) => path.split("/").pop().replace(/\.[^.]+$/, "");

/** Photo → full (2048 px) + thumb (450 px) WebP, both uploaded straight to Storage. */
async function uploadPhoto(file, eventPath, progress) {
    const uploaded = [];
    try {
        const stem = `${fileStem(file.name)}_${shortId()}`;
        const full = await toWebp(file, "full", `${stem}.webp`, (f) => progress(3 + f * 32));
        const thumb = await toWebp(full, "thumb", `${stem}.webp`, (f) => progress(35 + f * 5));
        const { width, height } = await imageSize(full);
        const main = await uploadWebp(full, `${STORAGE_FOLDER}/${eventPath}/${stem}.webp`, file, (f) => progress(40 + f * 50));
        uploaded.push(main.path);
        const small = await uploadWebp(thumb, `${STORAGE_FOLDER}/${eventPath}/thumbs/${stem}.webp`, file, (f) => progress(90 + f * 8));
        uploaded.push(small.path);
        return {
            uploaded,
            item: {
                type: "photo",
                url: main.url,
                storagePath: main.path,
                thumbnail: small.url,
                thumbPath: small.path,
                width,
                height,
                size: full.size,
            },
        };
    } catch (err) {
        err.uploaded = uploaded;
        throw err;
    }
}

async function uploadVideo(file, eventPath, progress) {
    const uploaded = [];
    try {
        const frame = await videoPoster(file);
        if (!frame) {
            throw new Error("this browser can't play this video. Convert it to MP4 (H.264) or paste a YouTube, Bilibili or Drive link instead");
        }
        if (frame.poster.type !== "image/webp") throw new Error(NO_WEBP);
        progress(5);
        const main = await uploadToStorage(file, STORAGE_FOLDER, { eventPath, onProgress: (f) => progress(5 + f * 88) });
        uploaded.push(main.path);
        const poster = await uploadWebp(frame.poster, `${STORAGE_FOLDER}/${eventPath}/thumbs/${stemOfPath(main.path)}.webp`, file, (f) =>
            progress(93 + f * 5)
        );
        uploaded.push(poster.path);
        return {
            uploaded,
            item: {
                type: "video",
                url: main.url,
                storagePath: main.path,
                thumbnail: poster.url,
                thumbPath: poster.path,
                width: frame.width,
                height: frame.height,
                duration: frame.duration,
                size: file.size,
            },
        };
    } catch (err) {
        err.uploaded = uploaded;
        throw err;
    }
}

/**
 * Uploads photos and videos (up to 50 MB) to Firebase Storage and adds them to the event,
 * one by one as each finishes. onProgress(fileIndex, percent) and onError(fileIndex, message) are optional.
 * Resolves to the number of items added.
 */
export async function uploadFiles(yearId, eventId, files, { onProgress, onError } = {}) {
    let added = 0;
    const eventPath = await eventFolderPath(yearId, eventId);
    await runPool(files, UPLOAD_CONCURRENCY, async (file, i) => {
        let uploaded = [];
        try {
            const isVideo = file.type.startsWith("video/");
            if (isVideo && (!VIDEO_TYPES.includes(file.type) || file.size > MAX_VIDEO_MB * 1024 * 1024)) {
                throw new Error(`videos must be MP4, MOV or WebM and at most ${MAX_VIDEO_MB} MB; paste a link for longer ones`);
            }
            const progress = (p) => onProgress?.(i, Math.round(p));
            progress(3);
            const result = await (isVideo ? uploadVideo(file, eventPath, progress) : uploadPhoto(file, eventPath, progress));
            uploaded = result.uploaded;
            const item = {
                id: uid(),
                source: "upload",
                provider: "upload",
                embedUrl: "",
                name: file.name,
                caption: "",
                ...result.item,
            };
            await changeEvent(yearId, eventId, (e) => ({ patch: { media: [...e.media, item] } }));
            added++;
            progress(100);
        } catch (err) {
            uploaded = uploaded.length ? uploaded : err.uploaded || [];
            if (uploaded.length) await removeFiles(uploaded);
            onError?.(i, err.message || "upload failed");
        }
    });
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
    await changeEvent(yearId, eventId, (e) => ({ patch: { media: [...e.media, item] } }));
    return item;
}

export async function updateMedia(yearId, eventId, mediaId, { caption }) {
    await changeEvent(yearId, eventId, (e) => ({
        patch: { media: e.media.map((m) => (m.id === mediaId ? { ...m, caption: (caption || "").trim() } : m)) },
    }));
}

export async function deleteMedia(yearId, eventId, mediaIds) {
    const ids = new Set(mediaIds);
    const { removed } = await changeEvent(yearId, eventId, (e) => ({
        removed: e.media.filter((m) => ids.has(m.id)),
        patch: { coverId: ids.has(e.coverId) ? "" : e.coverId, media: e.media.filter((m) => !ids.has(m.id)) },
    }));
    await removeFiles(storagePaths(removed));
}

export async function moveMedia(yearId, eventId, mediaId, delta) {
    await changeEvent(yearId, eventId, (e) => {
        const list = [...e.media];
        const from = list.findIndex((m) => m.id === mediaId);
        const to = from + delta;
        if (from < 0 || to < 0 || to >= list.length) return { patch: {} };
        [list[from], list[to]] = [list[to], list[from]];
        return { patch: { media: list } };
    });
}

// ---------- admin: one-time import of the old hardcoded /events pages ----------

/** Year terms that the old /events pages had. */
export const LEGACY_YEAR_IDS = Object.keys(EVENTS_BY_YEAR);

/**
 * Creates the old pages' terms and events (as drafts terms with published events) and links their
 * already-migrated photos. Events that already exist in the term (same slug) are skipped, so it can be re-run.
 */
export async function importLegacyEvents() {
    const response = await adminFetch("/api/events/legacy");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not load the old events.");

    const result = { events: 0, photos: 0 };
    for (const legacyYear of data.years) {
        const startYear = 2000 + Number(legacyYear.id.slice(0, 2));
        const yearSnap = await getDoc(yearRef(legacyYear.id));
        if (!yearSnap.exists()) await createYear({ startYear });
        const existing = await getDocs(eventsCol(legacyYear.id));
        const slugs = new Set(existing.docs.map((d) => d.data().slug));
        let order = Math.max(0, ...existing.docs.map((d) => Number(d.data().order) || 0));

        for (const ev of legacyYear.events) {
            const slug = slugify(ev.slug);
            if (slugs.has(slug)) continue;
            const media = ev.photos.map((p) => ({
                id: uid(),
                type: "photo",
                source: "upload",
                provider: "upload",
                url: p.url,
                thumbnail: "",
                embedUrl: "",
                width: 0,
                height: 0,
                name: p.name,
                size: 0,
                caption: "",
                legacy: true,
            }));
            await setDoc(doc(eventsCol(legacyYear.id)), {
                title: ev.title,
                slug,
                folder: ev.slug, // the folder its photos are already in (events/2526/Welcoming-Party)
                order: ++order,
                date: "",
                location: "",
                description: ev.description || "",
                coverId: "",
                links: ev.links.map((url, i) => ({ id: uid(), label: `Full photos${i ? ` (part ${i + 1})` : ""}`, url })),
                status: "published",
                media,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                createdBy: editor(),
                updatedBy: editor(),
            });
            slugs.add(slug);
            result.events++;
            result.photos += media.length;
        }
    }
    return result;
}

// ---------- admin: one-time previews for the imported photos ----------

/** Imported photos that still show their original file everywhere (no thumbnail, no WebP). */
const needsPreview = (m) => m.type === "photo" && m.source === "upload" && !m.thumbnail && (m.url || "").startsWith("/media/events/");

/** How many photos still need previews, over all terms. */
export function countPhotosWithoutPreview(years = []) {
    return years.reduce((n, y) => n + y.events.reduce((k, e) => k + e.media.filter(needsPreview).length, 0), 0);
}

/**
 * Gives every imported photo the same two WebP files a new upload gets (2048 px full view + 450 px thumbnail),
 * made in this browser from the original and uploaded into the event's folder. The original file is kept
 * (originalUrl) and never deleted. Safe to stop and re-run: finished photos are skipped.
 * onProgress({ done, failed, total }) after each photo. Resolves to { done, failed, total }.
 */
export async function makeMissingPreviews(years, { onProgress } = {}) {
    const jobs = years.flatMap((y) => y.events.flatMap((e) => e.media.filter(needsPreview).map((m) => ({ yearId: y.id, eventId: e.id, m }))));
    const result = { done: 0, failed: 0, total: jobs.length };
    const folders = new Map(); // "yearId/eventId" → Promise<eventPath>
    const folderOf = (yearId, eventId) => {
        const key = `${yearId}/${eventId}`;
        if (!folders.has(key)) folders.set(key, eventFolderPath(yearId, eventId));
        return folders.get(key);
    };

    await runPool(jobs, UPLOAD_CONCURRENCY, async ({ yearId, eventId, m }) => {
        const uploaded = [];
        try {
            const eventPath = await folderOf(yearId, eventId);
            const response = await fetch(m.url);
            if (!response.ok) throw new Error(`could not download ${m.url} (${response.status})`);
            const original = new File([await response.blob()], m.name || "photo.jpg", {
                type: response.headers.get("content-type") || "image/jpeg",
            });
            const stem = `${fileStem(m.name || "photo")}_${shortId()}`;
            const full = await toWebp(original, "full", `${stem}.webp`);
            const thumb = await toWebp(full, "thumb", `${stem}.webp`);
            const { width, height } = await imageSize(full);
            const main = await uploadWebp(full, `${STORAGE_FOLDER}/${eventPath}/${stem}.webp`, original);
            uploaded.push(main.path);
            const small = await uploadWebp(thumb, `${STORAGE_FOLDER}/${eventPath}/thumbs/${stem}.webp`, original);
            uploaded.push(small.path);
            const { applied } = await changeEvent(yearId, eventId, (e) => {
                // skip it if the photo was deleted or changed meanwhile
                const current = e.media.find((x) => x.id === m.id);
                if (!current || current.url !== m.url) return { applied: false, patch: {} };
                const item = {
                    ...current,
                    url: main.url,
                    storagePath: main.path,
                    thumbnail: small.url,
                    thumbPath: small.path,
                    width,
                    height,
                    size: full.size,
                    originalUrl: m.url,
                    legacy: false, // the WebP files are this dashboard's: deleting the photo deletes them (not the original)
                };
                return { applied: true, patch: { media: e.media.map((x) => (x.id === m.id ? item : x)) } };
            });
            if (!applied) await removeFiles(uploaded);
            result.done++;
        } catch (err) {
            console.warn(`Could not make previews for ${m.url}:`, err);
            if (uploaded.length) await removeFiles(uploaded);
            result.failed++;
        }
        onProgress?.({ ...result });
    });
    return result;
}

// ---------- views ----------

function viewsFromSnap(snap) {
    const map = {};
    snap.docs.forEach((d) => {
        const v = d.data();
        if (v.eventId) map[v.eventId] = { total: Number(v.total) || 0, media: v.media || {} };
    });
    return map;
}

/** Live { [eventId]: { total, media: { [mediaId]: count } } } for one term (admins only). Returns unsubscribe fn. */
export function subscribeYearViews(yearId, callback) {
    let cancelled = false;
    let unsub = () => {};
    // wait for the signed-in admin, otherwise the first read is denied
    auth.authStateReady().then(() => {
        if (cancelled) return;
        unsub = onSnapshot(
            query(collection(db, VIEWS_COLLECTION), where("yearId", "==", yearId)),
            (snap) => callback(viewsFromSnap(snap)),
            (err) => console.error("Error loading event views:", err)
        );
    });
    return () => {
        cancelled = true;
        unsub();
    };
}

/**
 * Counts a view of one photo/video, at most once per item per browser visit.
 * The counts are private: only the Events dashboard shows them.
 */
export async function recordView(yearId, eventId, mediaId) {
    const key = `ppitsz-event-view:${yearId}/${eventId}/${mediaId}`;
    try {
        if (sessionStorage.getItem(key)) return false;
        sessionStorage.setItem(key, "1");
    } catch {
        // private mode without storage: still count it
    }
    try {
        const res = await fetch("/api/events/view", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ yearId, eventId, mediaId }),
            keepalive: true,
        });
        return res.ok;
    } catch {
        return false;
    }
}

export function formatViews(n = 0) {
    return new Intl.NumberFormat("en", { notation: n >= 10000 ? "compact" : "standard" }).format(n);
}

// ---------- public site ----------

/** Live list of published year terms, newest first. Returns unsubscribe fn. */
export function subscribePublishedYears(callback, onError) {
    return onSnapshot(
        query(collection(db, YEARS_COLLECTION), where("status", "==", "published")),
        (snap) => callback(snap.docs.map((d) => normalizeYear(d.id, d.data())).sort(byStartYearDesc)),
        (err) => {
            console.error("Error loading event terms:", err);
            onError?.(err);
        }
    );
}

/** Live list of the published events of a published term, in order. Returns unsubscribe fn. */
export function subscribePublishedEvents(yearId, callback, onError) {
    return onSnapshot(
        query(eventsCol(yearId), where("status", "==", "published")),
        (snap) => callback(snap.docs.map((d) => normalizeEvent(d.id, d.data())).sort(byOrder)),
        (err) => {
            console.error("Error loading events:", err);
            onError?.(err);
        }
    );
}
