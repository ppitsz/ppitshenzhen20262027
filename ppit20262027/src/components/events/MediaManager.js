"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    UploadCloud, Link2, Images, Film, Star, Trash2, ChevronLeft, ChevronRight, X, CheckSquare, Square, Play, Loader2,
    MessageSquareText, AlertTriangle, ExternalLink, Eye, Maximize,
} from "lucide-react";
import {
    uploadFiles, addVideoLink, updateMedia, deleteMedia, moveMedia, updateEvent, parseVideoLink, countMedia, formatBytes, mediaThumb,
    formatDuration, formatViews, PROVIDER_LABEL, MAX_PHOTO_MB, MAX_VIDEO_MB, VIDEO_TYPES,
} from "@/services/events";
import { inputCls, report } from "./ui";
import { useIncremental } from "./useIncremental";
import ZoomableImage, { enterFullscreen } from "./ZoomableImage";

const FILTERS = [
    { key: "all", label: "All" },
    { key: "photo", label: "Photos", Icon: Images },
    { key: "video", label: "Videos", Icon: Film },
];

export default function MediaManager({ yearId, event, views }) {
    const [filter, setFilter] = useState("all");
    const [selecting, setSelecting] = useState(false);
    const [selected, setSelected] = useState(() => new Set());
    const [viewerIndex, setViewerIndex] = useState(null);

    const counts = countMedia(event.media);
    const items = filter === "all" ? event.media : event.media.filter((m) => m.type === filter);
    // the grid shows 24 items at a time and adds more while scrolling
    const { count, more, sentinel } = useIncremental(items.length, { page: 24, resetKey: `${event.id}:${filter}` });
    const mediaViews = views?.media || {};
    const coverId = event.coverId || event.media.find((m) => m.type === "photo")?.id;

    const toggle = (id) =>
        setSelected((s) => {
            const next = new Set(s);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    const stopSelecting = () => {
        setSelecting(false);
        setSelected(new Set());
    };
    const deleteSelected = () => {
        if (!confirm(`Delete ${selected.size} item${selected.size === 1 ? "" : "s"}? This cannot be undone.`)) return;
        report(deleteMedia(yearId, event.id, [...selected]));
        stopSelecting();
    };

    return (
        <section className="bg-[#1f1f1f] border border-gray-700 rounded-xl">
            <div className="px-5 py-4 border-b border-gray-700">
                <h3 className="font-bold">Documentation</h3>
                <p className="text-sm text-gray-400">
                    Photos and videos from this event, shown in this order on the website. Photos are resized to 2048 px for the
                    web; put full-resolution sets in the event&apos;s download links.
                </p>
            </div>

            <div className="p-5 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem] gap-4">
                <Dropzone yearId={yearId} eventId={event.id} />
                <VideoLinkForm yearId={yearId} eventId={event.id} />
            </div>

            {/* toolbar */}
            <div className="px-5 pb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                    {FILTERS.map((f) => {
                        const n = f.key === "all" ? event.media.length : f.key === "photo" ? counts.photos : counts.videos;
                        return (
                            <button
                                key={f.key}
                                type="button"
                                onClick={() => setFilter(f.key)}
                                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm transition ${
                                    filter === f.key ? "bg-purple-600 text-white" : "bg-[#2a2a2a] text-gray-300 hover:bg-gray-700"
                                }`}
                            >
                                {f.Icon && <f.Icon className="w-3.5 h-3.5" />} {f.label} <span className="opacity-60">({n})</span>
                            </button>
                        );
                    })}
                </div>
                {event.media.length > 0 &&
                    (selecting ? (
                        <div className="flex items-center gap-2 text-sm">
                            <span className="text-gray-400">{selected.size} selected</span>
                            <button
                                type="button"
                                onClick={() => setSelected(new Set(items.map((m) => m.id)))}
                                className="px-3 py-1.5 rounded-lg bg-[#2a2a2a] hover:bg-gray-700"
                            >
                                Select all
                            </button>
                            <button
                                type="button"
                                disabled={!selected.size}
                                onClick={deleteSelected}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-800 hover:bg-red-700 disabled:opacity-40"
                            >
                                <Trash2 className="w-4 h-4" /> Delete
                            </button>
                            <button type="button" onClick={stopSelecting} className="px-3 py-1.5 rounded-lg bg-[#2a2a2a] hover:bg-gray-700">
                                Done
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setSelecting(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-[#2a2a2a] hover:bg-gray-700"
                        >
                            <CheckSquare className="w-4 h-4" /> Select
                        </button>
                    ))}
            </div>

            {/* grid */}
            <div className="px-5 pb-5">
                {items.length === 0 ? (
                    <div className="text-center py-14 rounded-lg border border-dashed border-gray-700 text-gray-500">
                        {filter === "video" ? <Film className="w-10 h-10 mx-auto mb-2 text-gray-600" /> : <Images className="w-10 h-10 mx-auto mb-2 text-gray-600" />}
                        {event.media.length === 0
                            ? "No photos or videos yet. Drop files above or paste a video link."
                            : `No ${filter === "photo" ? "photos" : "videos"} yet.`}
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 2xl:grid-cols-5 gap-3">
                        {items.slice(0, count).map((m) => (
                            <MediaTile
                                key={m.id}
                                media={m}
                                views={mediaViews[m.id] || 0}
                                isCover={m.id === coverId}
                                canMoveBack={event.media[0]?.id !== m.id}
                                canMoveForward={event.media.at(-1)?.id !== m.id}
                                selecting={selecting}
                                selected={selected.has(m.id)}
                                onToggle={() => toggle(m.id)}
                                onOpen={() => setViewerIndex(items.indexOf(m))}
                                onCover={() => report(updateEvent(yearId, event.id, { coverId: m.id }))}
                                onMove={(d) => report(moveMedia(yearId, event.id, m.id, d))}
                                onDelete={() => confirm("Delete this item?") && report(deleteMedia(yearId, event.id, [m.id]))}
                            />
                        ))}
                    </div>
                )}
                {more && (
                    <div ref={sentinel} className="pt-6 text-center text-sm text-gray-500">
                        Loading more… ({count} of {items.length})
                    </div>
                )}
            </div>

            {viewerIndex !== null && items[viewerIndex] && (
                <Viewer
                    items={items}
                    views={mediaViews}
                    index={viewerIndex}
                    onIndex={setViewerIndex}
                    onClose={() => setViewerIndex(null)}
                    onCaption={(id, caption) => report(updateMedia(yearId, event.id, id, { caption }))}
                />
            )}
        </section>
    );
}

// ---------- upload ----------

function Dropzone({ yearId, eventId }) {
    const inputRef = useRef(null);
    const [dragging, setDragging] = useState(false);
    const [queue, setQueue] = useState([]); // { name, size, progress }
    const [errors, setErrors] = useState([]);

    const handleFiles = async (fileList) => {
        const files = [...fileList];
        const ok = [];
        const bad = [];
        for (const f of files) {
            if (f.type.startsWith("video/")) {
                if (f.size > MAX_VIDEO_MB * 1024 * 1024) {
                    bad.push(`${f.name}: videos over ${MAX_VIDEO_MB} MB can't be uploaded here. Put it on YouTube, Bilibili or Google Drive and paste the link instead.`);
                } else if (!VIDEO_TYPES.includes(f.type)) {
                    bad.push(`${f.name}: use an MP4, MOV or WebM video, or paste a YouTube, Bilibili or Drive link instead.`);
                } else ok.push(f);
            } else if (!f.type.startsWith("image/")) bad.push(`${f.name}: not a photo or video`);
            else if (f.size > MAX_PHOTO_MB * 1024 * 1024) bad.push(`${f.name}: larger than ${MAX_PHOTO_MB} MB`);
            else ok.push(f);
        }
        setErrors(bad);
        if (!ok.length) return;
        setQueue(ok.map((f) => ({ name: f.name, size: f.size, progress: 0 })));
        try {
            await uploadFiles(yearId, eventId, ok, {
                onProgress: (i, progress) => setQueue((q) => q.map((item, j) => (j === i ? { ...item, progress } : item))),
                onError: (i, message) => setErrors((e) => [...e, `${ok[i].name}: ${message}`]),
            });
        } catch (err) {
            setErrors((e) => [...e, err.message]);
        } finally {
            setQueue([]);
        }
    };

    const uploading = queue.length > 0;

    return (
        <div>
            <div
                role="button"
                tabIndex={0}
                onClick={() => !uploading && inputRef.current?.click()}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !uploading && inputRef.current?.click()}
                onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    if (!uploading) handleFiles(e.dataTransfer.files);
                }}
                className={`h-full min-h-[180px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center text-center p-6 cursor-pointer transition ${
                    dragging ? "border-purple-400 bg-purple-950/40" : "border-gray-600 hover:border-purple-500 hover:bg-[#262626]"
                }`}
            >
                <input
                    ref={inputRef}
                    type="file"
                    multiple
                    accept={`image/*,${VIDEO_TYPES.join(",")}`}
                    className="hidden"
                    onChange={(e) => {
                        handleFiles(e.target.files);
                        e.target.value = "";
                    }}
                />
                {uploading ? (
                    <div className="w-full max-w-sm space-y-2 text-left" onClick={(e) => e.stopPropagation()}>
                        <div className="text-sm font-semibold flex items-center gap-2 mb-1">
                            <Loader2 className="w-4 h-4 animate-spin" /> Uploading {queue.length} file{queue.length === 1 ? "" : "s"}…
                        </div>
                        {queue.map((f, i) => (
                            <div key={i}>
                                <div className="flex justify-between text-xs text-gray-400 mb-0.5">
                                    <span className="truncate mr-2">{f.name}</span>
                                    <span className="shrink-0">{formatBytes(f.size)}</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-gray-700 overflow-hidden">
                                    <div className="h-full bg-purple-500 transition-all" style={{ width: `${f.progress}%` }} />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <>
                        <UploadCloud className={`w-10 h-10 mb-2 ${dragging ? "text-purple-300" : "text-gray-500"}`} />
                        <p className="font-semibold">Drop photos &amp; videos here</p>
                        <p className="text-sm text-gray-400">
                            or <span className="text-purple-300 underline">browse files</span>
                        </p>
                        <p className="text-xs text-gray-500 mt-2">
                            Photos up to {MAX_PHOTO_MB} MB (saved as WebP, 2048 px) · MP4, MOV or WebM videos up to {MAX_VIDEO_MB} MB. Longer videos: paste a link on
                            the right.
                        </p>
                    </>
                )}
            </div>
            {errors.length > 0 && (
                <div className="mt-2 p-3 rounded-lg bg-red-950/50 border border-red-800 text-sm text-red-200">
                    <div className="flex items-center gap-2 font-semibold mb-1">
                        <AlertTriangle className="w-4 h-4" /> Some files weren&apos;t added
                    </div>
                    <ul className="list-disc pl-5 text-xs space-y-0.5">
                        {errors.map((e, i) => (
                            <li key={i}>{e}</li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}

function VideoLinkForm({ yearId, eventId }) {
    const [url, setUrl] = useState("");
    const [caption, setCaption] = useState("");
    const [error, setError] = useState("");
    const parsed = url.trim() ? parseVideoLink(url) : null;

    const submit = async (e) => {
        e.preventDefault();
        try {
            await addVideoLink(yearId, eventId, url, caption);
            setUrl("");
            setCaption("");
            setError("");
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <form onSubmit={submit} className="rounded-xl bg-[#262626] border border-gray-700 p-4 flex flex-col gap-3">
            <div>
                <p className="font-semibold flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-purple-300" /> Add a video link
                </p>
                <p className="text-xs text-gray-500">
                    For videos over {MAX_VIDEO_MB} MB. YouTube, Bilibili or Google Drive videos play right on the page (YouTube and
                    Drive need a VPN in mainland China; Bilibili doesn&apos;t).
                </p>
            </div>
            <div>
                <input
                    value={url}
                    onChange={(e) => {
                        setUrl(e.target.value);
                        setError("");
                    }}
                    placeholder="https://youtu.be/…"
                    aria-label="Video link"
                    className={inputCls}
                />
                {url.trim() && (
                    <p className={`text-xs mt-1 ${parsed ? (parsed.provider === "link" ? "text-yellow-400" : "text-green-400") : "text-red-300"}`}>
                        {!parsed
                            ? "Not a valid link"
                            : parsed.provider === "link"
                            ? "Unknown site: it will be shown as a link, not an embedded player"
                            : `✓ ${PROVIDER_LABEL[parsed.provider]} video detected`}
                    </p>
                )}
            </div>
            <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" aria-label="Caption" className={inputCls} />
            {error && <p className="text-xs text-red-300">{error}</p>}
            <button
                type="submit"
                disabled={!parsed}
                className="mt-auto px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 font-semibold text-sm disabled:opacity-40"
            >
                Add video
            </button>
        </form>
    );
}

// ---------- grid tile ----------

function MediaTile({ media: m, views, isCover, canMoveBack, canMoveForward, selecting, selected, onToggle, onOpen, onCover, onMove, onDelete }) {
    const thumb = mediaThumb(m);

    return (
        <div
            className={`group relative aspect-square rounded-lg overflow-hidden bg-black/50 border-2 transition ${
                selected ? "border-purple-500" : isCover ? "border-amber-400/80" : "border-transparent hover:border-gray-500"
            }`}
        >
            <button type="button" onClick={selecting ? onToggle : onOpen} className="absolute inset-0 w-full h-full" aria-label={selecting ? "Select" : "Open"}>
                {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt={m.caption || m.name || ""} loading="lazy" className="w-full h-full object-cover" />
                ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-800 to-gray-900">
                        <Film className="w-8 h-8 text-gray-500" />
                    </div>
                )}
                {m.duration > 0 && (
                    <span className="absolute bottom-1.5 right-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/75 pointer-events-none group-hover:opacity-0 transition">
                        {formatDuration(m.duration)}
                    </span>
                )}
                {m.type === "video" && (
                    <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="w-11 h-11 rounded-full bg-black/60 flex items-center justify-center">
                            <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                        </span>
                    </span>
                )}
            </button>

            {/* badges */}
            <div className="absolute top-1.5 left-1.5 flex gap-1 pointer-events-none">
                {isCover && (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400 text-black inline-flex items-center gap-0.5">
                        <Star className="w-3 h-3 fill-black" /> Cover
                    </span>
                )}
                {m.type === "video" && (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-black/70">{PROVIDER_LABEL[m.provider]}</span>
                )}
            </div>
            {!selecting && views > 0 && (
                <span
                    title={`${views} view${views === 1 ? "" : "s"}`}
                    className="absolute top-1.5 right-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/70 inline-flex items-center gap-1 pointer-events-none"
                >
                    <Eye className="w-3 h-3" /> {formatViews(views)}
                </span>
            )}
            {selecting && (
                <span className="absolute top-1.5 right-1.5 pointer-events-none">
                    {selected ? <CheckSquare className="w-5 h-5 text-purple-400 bg-black/60 rounded" /> : <Square className="w-5 h-5 text-white/80 bg-black/40 rounded" />}
                </span>
            )}
            {m.caption && (
                <div className="absolute bottom-0 inset-x-0 px-2 py-1 bg-gradient-to-t from-black/90 to-transparent text-[11px] truncate pointer-events-none group-hover:opacity-0 transition">
                    {m.caption}
                </div>
            )}

            {/* hover actions */}
            {!selecting && (
                <div className="absolute bottom-0 inset-x-0 p-1.5 flex justify-between bg-gradient-to-t from-black/90 to-transparent opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                    <div className="flex gap-0.5">
                        <TileBtn title="Move earlier" disabled={!canMoveBack} onClick={() => onMove(-1)}>
                            <ChevronLeft className="w-4 h-4" />
                        </TileBtn>
                        <TileBtn title="Move later" disabled={!canMoveForward} onClick={() => onMove(1)}>
                            <ChevronRight className="w-4 h-4" />
                        </TileBtn>
                    </div>
                    <div className="flex gap-0.5">
                        {thumb && !isCover && (
                            <TileBtn title="Use as event cover" onClick={onCover}>
                                <Star className="w-4 h-4" />
                            </TileBtn>
                        )}
                        <TileBtn title="Delete" danger onClick={onDelete}>
                            <Trash2 className="w-4 h-4" />
                        </TileBtn>
                    </div>
                </div>
            )}
        </div>
    );
}

function TileBtn({ title, onClick, disabled, danger, children }) {
    return (
        <button
            type="button"
            title={title}
            aria-label={title}
            disabled={disabled}
            onClick={onClick}
            className={`p-1.5 rounded-md bg-black/60 disabled:opacity-25 ${danger ? "text-red-300 hover:bg-red-900" : "text-white hover:bg-purple-700"}`}
        >
            {children}
        </button>
    );
}

// ---------- full-screen viewer ----------

function Viewer({ items, views, index, onIndex, onClose, onCaption }) {
    const m = items[index];
    const mediaRef = useRef(null);
    const itemViews = views[m.id] || 0;
    const playable = m.type === "video" && (m.source === "upload" || m.embedUrl);
    const [caption, setCaption] = useState(m.caption);
    useEffect(() => setCaption(m.caption), [m.id, m.caption]);

    const go = useCallback((d) => onIndex((index + d + items.length) % items.length), [index, items.length, onIndex]);

    useEffect(() => {
        const onKey = (e) => {
            if (e.target.tagName === "INPUT") return;
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowLeft") go(-1);
            if (e.key === "ArrowRight") go(1);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [go, onClose]);

    const saveCaption = () => caption !== m.caption && onCaption(m.id, caption.trim());

    // rendered into <body> so the fixed site header can never cover it
    return createPortal(
        <div className="fixed inset-0 z-[1100] bg-black/95 flex flex-col text-white font-montserrat" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between px-4 py-3">
                <span className="text-sm text-gray-400">
                    {index + 1} / {items.length}
                    {m.name && <span className="ml-3 text-gray-500">{m.name}</span>}
                    {m.size > 0 && <span className="ml-2 text-gray-600">{formatBytes(m.size)}</span>}
                    <span className="ml-3 inline-flex items-center gap-1 text-gray-400">
                        <Eye className="w-3.5 h-3.5" /> {formatViews(itemViews)} view{itemViews === 1 ? "" : "s"}
                    </span>
                </span>
                <div className="flex items-center gap-1">
                    {playable && (
                        <button
                            type="button"
                            onClick={() => enterFullscreen(mediaRef.current)}
                            aria-label="Fullscreen"
                            title="Fullscreen"
                            className="p-2.5 rounded-full bg-white/10 hover:bg-white/25 transition"
                        >
                            <Maximize className="w-5 h-5" />
                        </button>
                    )}
                    {m.source === "link" && (
                        <a href={m.url} target="_blank" rel="noopener noreferrer" title="Open original" className="p-2 rounded-lg hover:bg-white/10">
                            <ExternalLink className="w-5 h-5" />
                        </a>
                    )}
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        title="Close (Esc)"
                        className="p-2.5 rounded-full bg-white/10 hover:bg-white/25 transition"
                    >
                        <X className="w-6 h-6" />
                    </button>
                </div>
            </div>

            <div
                className="relative flex-1 min-h-0 flex items-center justify-center px-14"
                onClick={(e) => e.target === e.currentTarget && onClose()}
            >
                {items.length > 1 && (
                    <button type="button" onClick={() => go(-1)} aria-label="Previous" className="absolute left-2 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20">
                        <ChevronLeft className="w-6 h-6" />
                    </button>
                )}
                {m.type === "photo" ? (
                    <ZoomableImage key={m.id} src={m.url} alt={m.caption || ""} onBackgroundClick={onClose} />
                ) : m.source === "upload" ? (
                    <video
                        key={m.id}
                        ref={mediaRef}
                        src={m.url}
                        poster={m.thumbnail || undefined}
                        controls
                        autoPlay
                        playsInline
                        preload="metadata"
                        className="max-w-full max-h-full rounded bg-black"
                    />
                ) : m.embedUrl ? (
                    <iframe
                        key={m.id}
                        ref={mediaRef}
                        src={m.embedUrl}
                        title={m.caption || "Video"}
                        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                        allowFullScreen
                        className="w-full max-w-4xl aspect-video rounded bg-black"
                    />
                ) : (
                    <a href={m.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-purple-600 hover:bg-purple-500 font-semibold">
                        <ExternalLink className="w-5 h-5" /> Open video link
                    </a>
                )}
                {items.length > 1 && (
                    <button type="button" onClick={() => go(1)} aria-label="Next" className="absolute right-2 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20">
                        <ChevronRight className="w-6 h-6" />
                    </button>
                )}
            </div>

            <div className="p-4 flex justify-center">
                <div className="relative w-full max-w-xl">
                    <MessageSquareText className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        onBlur={saveCaption}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            if (e.key === "Escape") {
                                setCaption(m.caption);
                                e.currentTarget.blur();
                            }
                        }}
                        placeholder="Add a caption…"
                        aria-label="Caption"
                        className={`${inputCls} pl-9 bg-white/10 border-white/15`}
                    />
                </div>
            </div>
        </div>,
        document.body
    );
}
