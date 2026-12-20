import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { adminDb, HttpError, requireAdmin, requireUser } from "@/lib/tickets/server";
import { isGalleryFolder, RECRUITMENT_TEMPLATE } from "@/lib/media/legacy";
import { legacyPrivateUrl } from "./legacy-private.js";
import { fileStem } from "@/lib/slugify";

const MiB = 1024 * 1024;
const CHUNK_SIZE = 3 * MiB;
const SCHEMA = "ppitsz-website-media-v1";
const POLICIES = {
  Form: { limit: 5 * MiB },
  FormCover: { limit: 10 * MiB, image: true, public: true, admin: true },
  FormImages: { limit: 10 * MiB, image: true, public: true, admin: true },
  oprec_documents: { limit: 5 * MiB, pdf: true },
  news: { limit: 10 * MiB, image: true, public: true, admin: true },
  // Events dashboard: events/<yearId>/<Event-Folder>/<file> and …/thumbs/<file> (old uploads: events/<file>).
  // The migrated galleries live there too (events/<year>/<event>/<file>).
  // Photos and video still frames are WebP made in the browser and uploaded straight to Storage (storage.rules),
  // so this server upload now only takes videos (MP4/MOV/WebM, up to 50 MB); longer videos go on YouTube/Bilibili/Drive as links.
  events: { limit: 50 * MiB, imageLimit: 15 * MiB, image: true, video: true, public: true, admin: true },
  "email-attachments": { limit: 5 * MiB, admin: true },
  "email-signatures": { limit: 10 * MiB, image: true, public: true, admin: true },
};

/* "2627/harmoni-party": the year term and event folder inside events/. */
export const EVENT_PATH = /^\d{4}\/[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const THUMB_OF = /^[A-Za-z0-9_-]{1,100}$/;

/* events/<file> (old flat uploads), events/<year>/<folder>/<file> or events/<year>/<folder>/thumbs/<file> */
export function isEventFilePath(path) {
  const parts = typeof path === "string" ? path.split("/") : [];
  if (parts[0] !== "events" || !parts.every(validSegment)) return false;
  if (parts.length === 2) return true;
  return EVENT_PATH.test(`${parts[1]}/${parts[2]}`) && (parts.length === 4 || (parts.length === 5 && parts[3] === "thumbs"));
}

export function mediaBucket() {
  return bucket();
}

function bucket() {
  const name = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "ppitsz.firebasestorage.app";
  return getStorage().bucket(name);
}

function validSegment(value) {
  return typeof value === "string" && value.length > 0 && value !== "." && value !== ".." &&
    !/[\/\\\u0000-\u001f\u007f]/u.test(value) && Buffer.byteLength(value, "utf8") <= 900;
}

function storageFile(path) {
  const parts = typeof path === "string" ? path.split("/") : [];
  if (!parts.length || !parts.every(validSegment)) throw new HttpError(404, "File not found.");
  const folder = parts[0];
  if (parts.length === 2 && Object.hasOwn(POLICIES, folder)) {
    return { file: bucket().file(path), folder, policy: POLICIES[folder] };
  }
  // event folders, including the photos migrated from Cloudinary (events/2526/<Event>/…)
  if (parts.length > 2 && isEventFilePath(path)) {
    return { file: bucket().file(path), folder, policy: POLICIES.events, gallery: true };
  }
  const template = path === RECRUITMENT_TEMPLATE;
  const legacyEmail = parts.length === 2 && folder === "emails";
  if (!template && !legacyEmail) throw new HttpError(404, "File not found.");
  return { file: bucket().file(path), folder, policy: { legacy: true, download: template } };
}

export async function mediaObject(path) {
  const object = storageFile(path);
  const [info] = await object.file.getMetadata();
  if (info.metadata?.schema !== SCHEMA) throw new HttpError(404, "File not found.");
  if (object.policy.legacy) {
    if (!info.metadata.cloudinaryAssetId) throw new HttpError(404, "File not found.");
    object.policy.public = info.metadata.visibility === "public";
  }
  // migrated gallery photos keep the visibility they had on Cloudinary
  if (object.gallery && info.metadata.cloudinaryAssetId && info.metadata.visibility !== "public") {
    throw new HttpError(404, "File not found.");
  }
  if (object.folder === "events" && object.policy.public && info.contentType === "image/heic") {
    const preview = object.file.bucket.file(path + ".display.jpg");
    const [previewInfo] = await preview.getMetadata();
    if (previewInfo.metadata?.schema !== "ppitsz-website-media-variant-v1" ||
        previewInfo.metadata?.variantOf !== info.metadata.cloudinaryAssetId ||
        previewInfo.metadata?.originalSha256 !== info.metadata.sourceSha256 ||
        previewInfo.contentType !== "image/jpeg") {
      throw new HttpError(404, "Gallery preview not found.");
    }
    return { ...object, file: preview, info: previewInfo };
  }
  return { ...object, info };
}

let legacyIndex;

async function loadLegacyIndex() {
  const key = process.env.CLOUDINARY_LEGACY_MAP_OBJECT || "migration/cloudinary-legacy-v1.json";
  if (!/^migration\/cloudinary-legacy-[a-z0-9-]+\.json$/.test(key)) {
    throw new Error("Invalid legacy media index configuration.");
  }
  const file = bucket().file(key);
  const [info] = await file.getMetadata();
  if (info.metadata?.schema !== "ppitsz-cloudinary-legacy-index-v1" ||
      !(Number(info.size) > 0 && Number(info.size) <= 1024 * 1024)) {
    throw new Error("Invalid legacy media index.");
  }
  const [bytes] = await file.bucket.file(key, { generation: info.generation }).download();
  const index = JSON.parse(bytes.toString("utf8"));
  if (index.schema !== "ppitsz-cloudinary-legacy-index-v1" || typeof index.entries !== "object" ||
      !index.entries || Array.isArray(index.entries)) throw new Error("Invalid legacy media index.");
  return index.entries;
}

export async function legacyMediaObject(url, { attachment = false } = {}) {
  if (!legacyPrivateUrl(url)) throw new HttpError(404, "File not found.");
  legacyIndex ||= loadLegacyIndex().catch((error) => {
    legacyIndex = undefined;
    throw error;
  });
  const entry = (await legacyIndex)[createHash("sha256").update(url).digest("hex")];
  if (!entry || typeof entry.key !== "string" || typeof entry.assetId !== "string" ||
      !(attachment ? /^emails\// : /^(Form|oprec_documents|emails)\//).test(entry.key)) {
    throw new HttpError(404, "File not found.");
  }
  const object = await mediaObject(entry.key);
  if (object.info.metadata.cloudinaryAssetId !== entry.assetId) throw new HttpError(404, "File not found.");
  return object;
}

export async function listGalleryMedia(folder, pageToken) {
  if (!isGalleryFolder(folder)) throw new HttpError(404, "Gallery not found.");
  const prefix = folder + "/";
  const [files, nextQuery] = await bucket().getFiles({
    prefix, delimiter: "/", autoPaginate: false, maxResults: 15, pageToken,
  });
  return {
    images: files.filter(({ name, metadata }) =>
      validSegment(name.slice(prefix.length)) && metadata.metadata?.schema === SCHEMA &&
      metadata.metadata?.visibility === "public" && metadata.metadata?.cloudinaryAssetId
    ).map(({ name }) => mediaUrl(name)),
    nextCursor: nextQuery?.pageToken || null,
  };
}

/* Every public photo of one migrated gallery (events/<year>/<event>), for the one-time dashboard import. */
export async function listWholeGallery(folder) {
  if (!isGalleryFolder(folder)) throw new HttpError(404, "Gallery not found.");
  const prefix = folder + "/";
  const photos = [];
  let pageToken;
  do {
    const [files, nextQuery] = await bucket().getFiles({
      prefix, delimiter: "/", autoPaginate: false, maxResults: 500, pageToken,
    });
    for (const { name, metadata } of files) {
      if (validSegment(name.slice(prefix.length)) && metadata.metadata?.schema === SCHEMA &&
          metadata.metadata?.visibility === "public" && metadata.metadata?.cloudinaryAssetId) {
        photos.push({ url: mediaUrl(name), name: metadata.metadata.original || name.slice(prefix.length) });
      }
    }
    pageToken = nextQuery?.pageToken;
  } while (pageToken);
  return photos.sort((a, b) => a.url.localeCompare(b.url));
}

/* Deletes Events dashboard uploads (never the photos migrated from Cloudinary). Admins only. */
export async function deleteEventFiles(req) {
  await requireAdmin(req);
  let paths;
  try {
    paths = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8"))?.paths;
  } catch {
    throw new HttpError(400, "Invalid request.");
  }
  if (!Array.isArray(paths) || paths.length > 500) throw new HttpError(400, "Invalid file list.");
  if (!paths.every(isEventFilePath)) throw new HttpError(400, "Only Events dashboard uploads can be deleted.");
  let deleted = 0;
  await Promise.all(paths.map(async (path) => {
    const file = bucket().file(path);
    const [info] = await file.getMetadata().catch((error) => {
      if (Number(error.code) === 404) return [null];
      throw error;
    });
    if (!info || info.metadata?.cloudinaryAssetId) return; // already gone, or a migrated photo: keep
    await file.delete({ ignoreNotFound: true });
    deleted++;
  }));
  return { deleted };
}

export function publicCoverPath(url) {
  if (typeof url !== "string" || !url.startsWith("/media/FormCover/")) return null;
  try {
    const name = decodeURIComponent(url.slice("/media/FormCover/".length));
    return validSegment(name) ? `FormCover/${name}` : null;
  } catch {
    return null;
  }
}

export function mediaUrl(path) {
  return "/media/" + path.split("/").map(encodeURIComponent).join("/");
}

function rasterType(bytes) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  const prefix = bytes.toString("ascii", 0, 32);
  if (/^GIF8[79]a/.test(prefix)) return "image/gif";
  if (prefix.startsWith("RIFF") && prefix.slice(8, 12) === "WEBP") return "image/webp";
  if (prefix.slice(4, 8) === "ftyp" && /avif|avis/.test(prefix.slice(8))) return "image/avif";
  return null;
}

function videoType(bytes) {
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return "video/webm";
  if (bytes.toString("ascii", 4, 8) !== "ftyp") return null;
  const brand = bytes.toString("ascii", 8, 12);
  if (brand === "qt  ") return "video/quicktime";
  return /^(isom|iso[2-9]|mp4[12]|avc1|dash|M4V |mmp4|3gp[4-6]|3g2a)$/.test(brand) ? "video/mp4" : null;
}

const VIDEO_EXTENSIONS = { "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm" };

function pdfHeader(bytes) {
  return /%PDF-\d\.\d/.test(bytes.toString("latin1", 0, 1024));
}

function safeName(name) {
  return Array.from(name.replace(/[\/\\\u0000-\u001f\u007f]/gu, "_").trim()).slice(0, 180).join("") || "file";
}

async function readBody(request, maxBytes) {
  const chunks = [];
  let size = 0;
  if (!request.body) throw new HttpError(400, "Upload body is missing.");
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new HttpError(413, "Upload body is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

/* 6 random lowercase letters/digits, like the migrated files (…_jppqgg.jpg). */
export function shortId() {
  return Array.from(randomBytes(6), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
}

function fileName(folder, original, uid, formId, fileType, mime, suppliedName, event) {
  const timestamp = Date.now();
  const stem = original.replace(/\.[^.]+$/, "") || "file";
  const extension = mime.startsWith("image/") ? (mime === "image/jpeg" ? ".jpg" : "." + mime.slice(6)) :
    VIDEO_EXTENSIONS[mime] ? VIDEO_EXTENSIONS[mime] :
    mime === "application/pdf" ? ".pdf" : original.match(/\.[a-z0-9]{1,16}$/i)?.[0] || "";
  switch (folder) {
    case "Form": return `${formId}_${uid}_${timestamp}${extension}`;
    case "FormCover": return `cover_${timestamp}${extension}`;
    case "oprec_documents": return `${uid}_${fileType}_${timestamp}${extension}`;
    case "email-attachments":
    case "email-signatures": return `${timestamp}_${stem}${extension}`;
    // events/2627/harmoni-party/IMG_1234_k3x9qa.jpg, thumbnail: …/thumbs/IMG_1234_k3x9qa.jpg
    case "events": return event.thumbOf
      ? `${event.path}/thumbs/${event.thumbOf}${extension}`
      : `${event.path}/${fileStem(original)}_${shortId()}${extension}`;
    default: return `${suppliedName ? randomBytes(12).toString("hex") : `edited-${timestamp}`}${extension}`;
  }
}

function encryptionKey() {
  const secret = process.env.FIREBASE_PRIVATE_KEY;
  if (!secret) throw new Error("Firebase credentials are missing.");
  return createHash("sha256").update("ppitsz-media-upload:").update(secret).digest();
}

function seal(state) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(state)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function unseal(token) {
  try {
    if (!token || token.length > 6144) throw new Error();
    const data = Buffer.from(token, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString());
  } catch {
    throw new HttpError(400, "Invalid upload session.");
  }
}

export async function startUpload(req) {
  const user = await requireUser(req);
  const body = await readBody(req, 8192);
  const input = await new Response(body, { headers: req.headers }).formData().catch(() => {
    throw new HttpError(400, "Invalid upload request.");
  });
  const folder = input.get("folder");
  if (!Object.hasOwn(POLICIES, folder)) throw new HttpError(400, "Unknown upload folder.");
  const policy = POLICIES[folder];
  if (policy.admin) await requireAdmin(req);
  const size = Number(input.get("size"));
  if (!Number.isSafeInteger(size) || size < 1) throw new HttpError(400, "Choose a non-empty file.");
  if (size > policy.limit) throw new HttpError(413, `File must be at most ${policy.limit / MiB} MB.`);
  const formId = input.get("formId");
  const fileType = input.get("fileType");
  if (folder === "Form") {
    if (!validSegment(formId) || Buffer.byteLength(formId) > 400) throw new HttpError(400, "Invalid form ID.");
    const form = (await adminDb().collection("forms").doc(formId).get()).data();
    if (!form || form.isClosed === true) throw new HttpError(403, "This form is closed.");
  }
  let event = null;
  if (folder === "events") {
    const path = input.get("eventPath");
    const thumbOf = input.get("thumbOf");
    if (typeof path !== "string" || !EVENT_PATH.test(path)) throw new HttpError(400, "Invalid event folder.");
    if (thumbOf !== null && (typeof thumbOf !== "string" || !THUMB_OF.test(thumbOf))) {
      throw new HttpError(400, "Invalid thumbnail name.");
    }
    event = { path, thumbOf };
  }
  if (policy.pdf && !["statement", "cv", "test"].includes(fileType)) {
    throw new HttpError(400, "Invalid application document type.");
  }
  const sample = input.get("sample");
  const name = input.get("name");
  if (!(sample instanceof Blob) || sample.size !== Math.min(size, 1024) || typeof name !== "string") {
    throw new HttpError(400, "Invalid file metadata.");
  }
  const bytes = Buffer.from(await sample.arrayBuffer());
  const image = rasterType(bytes);
  const video = policy.video && !image ? videoType(bytes) : null;
  const pdf = pdfHeader(bytes);
  if (policy.image && !image && !video) {
    throw new HttpError(415, policy.video
      ? "Use a JPEG, PNG, GIF, WebP, or AVIF image, or an MP4, MOV, or WebM video."
      : "Use a JPEG, PNG, GIF, WebP, or AVIF image.");
  }
  if (image && policy.imageLimit && size > policy.imageLimit) {
    throw new HttpError(413, `Images must be at most ${policy.imageLimit / MiB} MB.`);
  }
  if (policy.pdf && !pdf) throw new HttpError(415, "Use a PDF document.");
  const mime = image || video || (pdf ? "application/pdf" : "application/octet-stream");
  const declaredType = input.get("contentType");
  const originalType = typeof declaredType === "string" && /^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/i.test(declaredType)
    ? declaredType : mime;
  const original = safeName(name);
  const key = `${folder}/${fileName(folder, original, user.uid, formId, fileType, mime, Boolean(name), event)}`;
  const id = randomUUID();
  const { file } = storageFile(key);
  const [uri] = await file.createResumableUpload({
    preconditionOpts: { ifGenerationMatch: 0 },
    metadata: {
      contentType: mime,
      contentLength: size,
      metadata: { schema: SCHEMA, uid: user.uid, original, originalType, id },
    },
  });
  const token = seal({
    uri, key, id, size, uid: user.uid, expires: Date.now() + 30 * 60 * 1000,
    sample: createHash("sha256").update(bytes).digest("hex"),
  });
  return { token };
}

function uploadedOffset(response, size) {
  const range = response.headers.get("range");
  const offset = range === null ? 0 : Number(/^bytes=0-(\d+)$/.exec(range)?.[1]) + 1;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= size) throw new Error("Invalid upload offset.");
  return offset;
}

async function sendChunk(state, range, body) {
  const response = await fetch(state.uri, {
    method: "PUT",
    headers: { "Content-Range": range, "Content-Length": String(body?.length ?? 0) },
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(25_000),
  });
  await response.body?.cancel();
  return response;
}

export async function continueUpload(req) {
  const user = await requireUser(req);
  const state = unseal(req.headers.get("upload-session"));
  if (state.uid !== user.uid) throw new HttpError(403, "This upload belongs to another account.");
  if (state.expires <= Date.now()) throw new HttpError(410, "Upload expired. Please start again.");
  const { file, policy } = storageFile(state.key);
  if (policy.admin) await requireAdmin(req);
  const start = Number(req.headers.get("upload-offset"));
  const length = Math.min(CHUNK_SIZE, state.size - start);
  const declaredLength = req.headers.get("content-length");
  if (!req.headers.has("upload-offset") || !Number.isSafeInteger(start) ||
      start < 0 || start >= state.size || start % CHUNK_SIZE || (declaredLength !== null && Number(declaredLength) !== length)) {
    throw new HttpError(400, "Invalid upload chunk.");
  }
  const body = await readBody(req, length);
  if (body.length !== length) throw new HttpError(400, "Incomplete upload chunk.");
  if (!start && createHash("sha256").update(body.subarray(0, 1024)).digest("hex") !== state.sample) {
    throw new HttpError(400, "The uploaded file differs from the selected file.");
  }

  const end = start + length;
  let result = await sendChunk(state, `bytes */${state.size}`);
  if (result.status === 308) {
    const stored = uploadedOffset(result, state.size);
    if (stored >= end) return { nextOffset: end };
    if (stored < start) throw new HttpError(409, "Upload chunks arrived out of order.");
    result = await sendChunk(state, `bytes ${stored}-${end - 1}/${state.size}`, body.subarray(stored - start));
    if (result.status === 308) {
      const nextOffset = uploadedOffset(result, state.size);
      if (nextOffset !== end) throw new HttpError(503, "Upload interrupted. Retrying this chunk.");
      return { nextOffset };
    }
  }
  if ([200, 201, 404, 410, 412].includes(result.status)) {
    const [info] = await file.getMetadata().catch((error) => {
      if (Number(error.code) === 404) throw new HttpError(410, "Upload expired. Please start again.");
      throw error;
    });
    if (info.metadata?.id !== state.id) throw new HttpError(409, "A file with this name already exists. Please retry.");
    if (Number(info.size) !== state.size) throw new Error("Unexpected uploaded file size.");
    return { nextOffset: state.size, path: state.key, url: mediaUrl(state.key) };
  }
  throw new HttpError(503, "Storage could not accept the upload. Please retry.");
}

export function mediaError(error) {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
  if (Number(error.code) === 404) return Response.json({ error: "File not found." }, { status: 404 });
  console.error("Website media request failed", error?.name, error?.code);
  return Response.json({ error: "Storage is temporarily unavailable." }, { status: 503 });
}
