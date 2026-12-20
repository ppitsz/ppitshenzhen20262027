import { Readable } from "node:stream";
import { accountFromCookie } from "@/lib/account/server";
import { legacyMediaObject, mediaError, mediaObject } from "@/lib/media/server";
import { adminDb, HttpError, requireUser } from "@/lib/tickets/server";

export const runtime = "nodejs";

// Videos are sent in pieces of at most 4 MB: each response stays short on slow connections,
// and the player asks for the next piece by itself.
const VIDEO_PIECE = 4 * 1024 * 1024;

function byteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return false;
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const last = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(first) && first >= 0 && first <= last && first < size
    ? { start: first, end: last } : false;
}

async function serve(request, context, head = false) {
  try {
    const { path } = await context.params;
    if (!Array.isArray(path) || path.some((part) => part.includes("/"))) {
      throw new HttpError(404, "File not found.");
    }
    const legacy = request.method === "POST";
    let user;
    let object;
    if (legacy) {
      if (path.length !== 1 || path[0] !== "legacy") throw new HttpError(404, "File not found.");
      user = await requireUser(request);
      const chunks = [];
      let bytes = 0;
      if (!request.body) throw new HttpError(400, "Missing file reference.");
      for await (const chunk of request.body) {
        bytes += chunk.byteLength;
        if (bytes > 4096) throw new HttpError(413, "File reference too large.");
        chunks.push(chunk);
      }
      let url;
      try { url = JSON.parse(Buffer.concat(chunks).toString("utf8"))?.url; }
      catch { throw new HttpError(400, "Invalid file reference."); }
      object = await legacyMediaObject(url);
    } else {
      object = await mediaObject(path.join("/"));
    }
    const { file, folder, info, policy } = object;
    if (legacy || !policy.public) {
      user ||= request.headers.has("authorization")
        ? await requireUser(request)
        : await accountFromCookie(request);
      if (!user) throw new HttpError(401, "Sign in to open this file.");
      const ownsFile = (folder === "Form" || folder === "oprec_documents") && info.metadata.uid === user.uid;
      if (!ownsFile) {
        const profile = await adminDb().collection("users").doc(user.uid).get();
        if (profile.data()?.admin !== true) throw new HttpError(404, "File not found.");
      }
    }

    const size = Number(info.size);
    const type = info.contentType || "application/octet-stream";
    const inline = (policy.public && !policy.download) || (folder === "Form" && type.startsWith("image/"));
    const name = info.metadata.original || path.at(-1);
    const quotedName = encodeURIComponent(name).replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16));
    const etag = `"gcs-${info.generation}"`;
    // Files stored as immutable (Events dashboard WebP photos) never change at their path: browsers and the
    // Vercel CDN keep them for a year (s-maxage is for the CDN). Other public files stay at one hour.
    const immutable = policy.public && !legacy && /\bimmutable\b/.test(info.cacheControl || "");
    const headers = {
      "Accept-Ranges": "bytes",
      "Cache-Control": immutable
        ? "public, max-age=31536000, s-maxage=31536000, immutable"
        : policy.public && !legacy ? "public, max-age=3600" : "private, no-store",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${quotedName}`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Type": type,
      "ETag": etag,
      "X-Content-Type-Options": "nosniff",
    };
    const ifRange = request.headers.get("if-range");
    // This route advertises a strong ETag only. Dates and weak tags trigger a full response.
    const range = !head && !legacy && (!ifRange || ifRange === etag) ? byteRange(request.headers.get("range"), size) : null;
    if (range === false) {
      return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
    }
    if (range && type.startsWith("video/")) range.end = Math.min(range.end, range.start + VIDEO_PIECE - 1);
    if (range) {
      headers["Content-Range"] = `bytes ${range.start}-${range.end}/${size}`;
    }
    // Keep large responses streaming through Vercel's buffered response limit.
    const length = range ? range.end - range.start + 1 : size;
    if (head || length <= 4_500_000) headers["Content-Length"] = String(length);

    // Pin the read to the generation used for authorization and response headers.
    const source = file.bucket.file(file.name, { generation: info.generation });
    const body = head ? null : Readable.toWeb(source.createReadStream(range || {}));
    return new Response(body, { status: range ? 206 : 200, headers });
  } catch (error) {
    const response = mediaError(error);
    if (request.method === "POST") response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}

export function GET(request, context) {
  return serve(request, context);
}

export function HEAD(request, context) {
  return serve(request, context, true);
}

export function POST(request, context) {
  return serve(request, context);
}
