import { adminFetch } from "./adminApi";
import { legacyPrivateUrl } from "../lib/media/legacy-private.js";

const CHUNK_SIZE = 3 * 1024 * 1024;
const SITE_ORIGIN = "https://ppitshenzhen.org";

async function uploadRequest(options) {
  const response = await adminFetch("/api/media/upload", options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Storage upload failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function uploadFile(file, metadata, onProgress) {
  const { token } = await uploadRequest({ method: "POST", body: metadata });
  let offset = 0;
  onProgress?.(0);
  while (offset < file.size) {
    const end = Math.min(offset + CHUNK_SIZE, file.size);
    const options = {
      method: "PUT",
      headers: { "Upload-Session": token, "Upload-Offset": String(offset) },
      body: file.slice(offset, end),
    };
    let result;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        result = await uploadRequest(options);
        break;
      } catch (error) {
        if (attempt === 2 || (error.status && error.status < 500 && error.status !== 429)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
    if (result.path && result.url && result.nextOffset === file.size) {
      onProgress?.(1);
      return result;
    }
    if (result.nextOffset !== end || end === file.size) throw new Error("Storage did not finish the upload.");
    offset = end;
    onProgress?.(offset / file.size);
  }
}

/*
 * onProgress(fraction 0–1) is optional. Resolves to { path, url }: save both where the file may be deleted later.
 * Folder "events" needs eventPath ("2627/harmoni-party"); thumbOf (name of the main file without extension)
 * puts the file in that event's thumbs/ folder under the same name.
 */
export async function uploadMedia(file, folder, { formId, fileType, eventPath, thumbOf, onProgress } = {}) {
  if (!(file instanceof Blob) || !file.size) throw new Error("Choose a non-empty file.");
  const metadata = new FormData();
  metadata.set("folder", folder);
  metadata.set("size", String(file.size));
  metadata.set("name", file.name || "");
  metadata.set("contentType", file.type);
  metadata.set("sample", file.slice(0, 1024));
  if (formId) metadata.set("formId", formId);
  if (fileType) metadata.set("fileType", fileType);
  if (eventPath) metadata.set("eventPath", eventPath);
  if (thumbOf) metadata.set("thumbOf", thumbOf);
  try {
    return await uploadFile(file, metadata, onProgress);
  } catch (error) {
    if (error.status !== 409 && error.status !== 410) throw error;
    return uploadFile(file, metadata, onProgress);
  }
}

/* Removes Events dashboard uploads (paths like "events/<file>") from Storage. */
export async function deleteEventFiles(paths) {
  if (!paths.length) return;
  const response = await adminFetch("/api/media/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paths }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Could not delete the files from storage.");
  }
}

export function formResponseMediaUrl(path) {
  // Sheets exports the answer verbatim, so it needs a stable, absolute URL.
  return new URL(path, SITE_ORIGIN).href;
}

export function privateMediaPath(url) {
  if (typeof url !== "string") return null;
  const formPrefix = SITE_ORIGIN + "/media/Form/";
  const path = url.startsWith(formPrefix) ? url.slice(SITE_ORIGIN.length) : url;
  return /^\/media\/(Form|oprec_documents|email-attachments|emails)\/[^/?#]+$/.test(path) ? path : null;
}

export async function openPrivateMedia(url, fallbackName) {
  const path = privateMediaPath(url);
  const legacy = legacyPrivateUrl(url);
  if (!path && !legacy) throw new Error("Invalid file link.");
  const response = legacy ? await adminFetch("/media/legacy", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: legacy }),
  }) : await adminFetch(path);
  if (!response.ok) throw new Error("Could not open the uploaded file. Check your sign-in and try again.");
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(response.headers.get("content-disposition"))?.[1];
  anchor.download = encodedName ? decodeURIComponent(encodedName) : fallbackName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export function privateMediaLink(url) {
  const legacy = legacyPrivateUrl(url);
  return legacy ? { href: "#", "data-legacy-media": legacy } : { href: privateMediaPath(url) || url };
}

export function downloadPrivateMediaOnClick(event) {
  const legacy = event.currentTarget.getAttribute("data-legacy-media");
  const url = legacy || event.currentTarget.getAttribute("href");
  if (!legacy && (!privateMediaPath(url) || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
  event.preventDefault();
  openPrivateMedia(url, "download").catch((error) => alert(error.message));
}
