"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import {
    ArrowLeft, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, ExternalLink, Film, Images, MapPin, Maximize, Play, X,
} from "lucide-react";
import {
    subscribePublishedYears, subscribePublishedEvents, recordView,
    eventCover, countMedia, formatEventDate, formatDuration, mediaThumb, PROVIDER_LABEL,
} from "@/services/events";
import { useIncremental } from "./useIncremental";
import ZoomableImage, { enterFullscreen } from "./ZoomableImage";

/* The Events tab of /news: ?tab=events&year=<yearId>&event=<slug> */

function readParams() {
    const p = new URLSearchParams(window.location.search);
    return { year: p.get("year"), event: p.get("event") };
}

function writeParams(year, event) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "events");
    year ? url.searchParams.set("year", year) : url.searchParams.delete("year");
    event ? url.searchParams.set("event", event) : url.searchParams.delete("event");
    window.history.replaceState(window.history.state, "", url);
}

const isWebLink = (url) => /^https?:\/\//i.test(url || "");

export default function PublicEvents() {
    const topRef = useRef(null);
    const [years, setYears] = useState(null);
    const [yearsFailed, setYearsFailed] = useState(false);
    const [yearId, setYearId] = useState(null);
    const [eventSlug, setEventSlug] = useState(null);
    const [events, setEvents] = useState(null);

    useEffect(() => {
        const { year, event } = readParams();
        setYearId(year);
        setEventSlug(event);
        return subscribePublishedYears(setYears, () => {
            setYears([]);
            setYearsFailed(true);
        });
    }, []);

    const activeYear = years?.find((y) => y.id === yearId) || years?.[0] || null;
    const activeYearId = activeYear?.id;

    useEffect(() => {
        if (!activeYearId) return;
        setEvents(null);
        return subscribePublishedEvents(activeYearId, setEvents, () => setEvents([]));
    }, [activeYearId]);

    const event = events?.find((e) => e.slug === eventSlug) || null;

    const chooseYear = (id) => {
        setYearId(id);
        setEventSlug(null);
        writeParams(id, null);
    };
    const openEvent = (slug) => {
        setEventSlug(slug);
        writeParams(activeYearId, slug);
        topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    // counts the view on the server; the counts are only shown in the Events dashboard
    const countView = useCallback((eventId, mediaId) => recordView(activeYearId, eventId, mediaId), [activeYearId]);

    return (
        <div role="tabpanel" ref={topRef} className="relative z-10 scroll-mt-28">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
                <div>
                    <h2 className="text-sm font-bold tracking-[0.2em] text-white/70 uppercase mb-2">Event Highlights</h2>
                    <p className="text-2xl md:text-3xl font-bold text-white">
                        {activeYear?.theme ? `“${activeYear.theme}”` : "Relive every moment with PPITSZ"}
                    </p>
                </div>
                {years && years.length > 0 && (
                    <label className="relative self-start md:self-auto">
                        <span className="sr-only">Choose a year term</span>
                        <CalendarDays className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-amber-400 pointer-events-none" />
                        <select
                            value={activeYearId}
                            onChange={(e) => chooseYear(e.target.value)}
                            className="appearance-none cursor-pointer bg-white/10 hover:bg-white/15 border border-white/20 focus:border-amber-400 focus:outline-none rounded-full pl-10 pr-10 py-2 text-sm font-semibold text-white transition"
                        >
                            {years.map((y) => (
                                <option key={y.id} value={y.id} className="bg-[#61090A] text-white">
                                    PPITSZ {y.label}
                                </option>
                            ))}
                        </select>
                        <ChevronDown className="w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2 text-white/70 pointer-events-none" />
                    </label>
                )}
            </div>

            {!years || (activeYear && !events) ? (
                <GridSkeleton />
            ) : !activeYear ? (
                <Placeholder
                    title={yearsFailed ? "Couldn't load events" : "Coming Soon"}
                    text={
                        yearsFailed
                            ? "We couldn't load the event galleries right now. Please try again later."
                            : "Event galleries will appear here soon. Check back for the documentation of every PPITSZ event!"
                    }
                />
            ) : events.length === 0 ? (
                <Placeholder title="Coming Soon" text={`The ${activeYear.label} event galleries will appear here soon.`} />
            ) : event ? (
                <EventDetail
                    event={event}
                    onView={(mediaId) => countView(event.id, mediaId)}
                    onBack={() => openEvent(null)}
                />
            ) : (
                <EventGrid events={events} onOpen={openEvent} />
            )}
        </div>
    );
}

// ---------- event list ----------

function EventGrid({ events, onOpen }) {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {events.map((e) => {
                const cover = eventCover(e, { thumb: true });
                const c = countMedia(e.media);
                return (
                    <button
                        key={e.id}
                        type="button"
                        onClick={() => onOpen(e.slug)}
                        className="group text-left rounded-2xl overflow-hidden bg-[#61090A] border border-white/15 hover:border-amber-400/70 shadow-xl transition"
                    >
                        <div className="relative aspect-[4/3] bg-gradient-to-br from-[#7E0C0E] to-[#3d0506] overflow-hidden">
                            {cover ? (
                                <Image src={cover} alt="" fill unoptimized sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover group-hover:scale-105 transition duration-500" />
                            ) : (
                                <Images className="w-12 h-12 text-white/20 absolute inset-0 m-auto" />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                            <div className="absolute bottom-3 left-4 flex gap-3 text-xs font-semibold text-white/90">
                                {c.photos > 0 && (
                                    <span className="inline-flex items-center gap-1"><Images className="w-3.5 h-3.5" /> {c.photos}</span>
                                )}
                                {c.videos > 0 && (
                                    <span className="inline-flex items-center gap-1"><Film className="w-3.5 h-3.5" /> {c.videos}</span>
                                )}
                            </div>
                        </div>
                        <div className="p-5">
                            <h3 className="text-xl font-bold text-white group-hover:text-amber-300 transition">{e.title}</h3>
                            {(e.date || e.location) && (
                                <p className="text-sm text-white/60 mt-1">
                                    {[formatEventDate(e.date), e.location].filter(Boolean).join(" · ")}
                                </p>
                            )}
                            {e.description && <p className="text-sm text-white/75 mt-2 line-clamp-2">{e.description}</p>}
                        </div>
                    </button>
                );
            })}
        </div>
    );
}

// ---------- one event ----------

const PAGE = 24;

/** 2 columns on phones, 3 on tablets, 4 on desktop. */
function useColumnCount() {
    const [cols, setCols] = useState(2);
    useEffect(() => {
        const lg = window.matchMedia("(min-width: 1024px)");
        const md = window.matchMedia("(min-width: 768px)");
        const update = () => setCols(lg.matches ? 4 : md.matches ? 3 : 2);
        update();
        lg.addEventListener("change", update);
        md.addEventListener("change", update);
        return () => {
            lg.removeEventListener("change", update);
            md.removeEventListener("change", update);
        };
    }, []);
    return cols;
}

/** height / width of a tile; unknown sizes get a sensible default. */
function tileRatio(m) {
    if (m.width > 0 && m.height > 0) return m.height / m.width;
    return m.type === "video" ? 9 / 16 : 3 / 4;
}

/**
 * Masonry columns filled in display order, each item going to the shortest column.
 * Earlier items never move when the next page is added (unlike CSS columns).
 */
function toColumns(items, cols) {
    const columns = Array.from({ length: cols }, () => ({ height: 0, items: [] }));
    items.forEach((m, index) => {
        const target = columns.reduce((a, b) => (b.height < a.height ? b : a));
        target.items.push({ m, index });
        target.height += tileRatio(m);
    });
    return columns.map((c) => c.items);
}

function EventDetail({ event, onView, onBack }) {
    const [viewer, setViewer] = useState(null); // index into event.media
    const media = event.media;
    const links = (event.links || []).filter((l) => isWebLink(l.url));
    const cols = useColumnCount();
    const { count, more, sentinel } = useIncremental(media.length, { page: PAGE, resetKey: event.id });
    const columns = useMemo(() => toColumns(media.slice(0, count), cols), [media, count, cols]);

    return (
        <div>
            <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-2 text-sm font-semibold text-white/70 hover:text-white mb-5"
            >
                <ArrowLeft className="w-4 h-4" /> All events
            </button>

            <div className="mb-8">
                <h3 className="text-3xl md:text-4xl font-bold font-cinzel text-white mb-2">{event.title}</h3>
                {(event.date || event.location) && (
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/70 mb-3">
                    {event.date && (
                        <span className="inline-flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-amber-400" /> {formatEventDate(event.date)}</span>
                    )}
                    {event.location && (
                        <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4 text-amber-400" /> {event.location}</span>
                    )}
                </div>
                )}
                {event.description && <p className="text-white/85 max-w-3xl leading-relaxed">{event.description}</p>}
                {links.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-4">
                        {links.map((l) => (
                            <a
                                key={l.id || l.url}
                                href={l.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-[#61090A] text-sm font-bold transition"
                            >
                                <Download className="w-4 h-4" /> {l.label || "Download photos"}
                            </a>
                        ))}
                    </div>
                )}
            </div>

            {media.length === 0 ? (
                <Placeholder title="Photos coming soon" text="The photos and videos of this event will be added soon." />
            ) : (
                <>
                    <div className="flex gap-3 sm:gap-4 items-start">
                        {columns.map((column, c) => (
                            <div key={c} className="flex-1 min-w-0 flex flex-col gap-3 sm:gap-4">
                                {column.map(({ m, index }) => (
                                    <Tile key={m.id} m={m} onOpen={() => setViewer(index)} />
                                ))}
                            </div>
                        ))}
                    </div>
                    {more && (
                        <div ref={sentinel} className="py-8 text-center text-sm text-white/50">
                            Loading more…
                        </div>
                    )}
                </>
            )}

            {viewer !== null && media[viewer] && (
                <Viewer items={media} index={viewer} onView={onView} onIndex={setViewer} onClose={() => setViewer(null)} />
            )}
        </div>
    );
}

/** A photo or video in the grid. Only the small preview image loads, and only near the screen. */
function Tile({ m, onOpen }) {
    const thumb = mediaThumb(m);
    const isVideo = m.type === "video";
    return (
        <button
            type="button"
            onClick={onOpen}
            style={{ aspectRatio: `1 / ${tileRatio(m)}` }}
            className="group relative block w-full rounded-xl overflow-hidden bg-white/5 bg-gradient-to-br from-[#7E0C0E] to-[#3d0506]"
            aria-label={m.caption || (isVideo ? "Play video" : "Open photo")}
        >
            {thumb && (
                <Image src={thumb} alt={m.caption || ""} fill unoptimized sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover group-hover:scale-[1.03] transition duration-300" />
            )}
            {isVideo && (
                <>
                    <span className="absolute inset-0 flex items-center justify-center">
                        <span className="w-12 h-12 rounded-full bg-black/60 group-hover:bg-amber-400 group-hover:text-[#61090A] text-white flex items-center justify-center transition">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                    </span>
                    {m.source === "link" && (
                        <span className="absolute top-2 left-2 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-black/70 text-white">
                            {PROVIDER_LABEL[m.provider] || "Video"}
                        </span>
                    )}
                    {m.duration > 0 && (
                        <span className="absolute top-2 right-2 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-black/75 text-white">
                            {formatDuration(m.duration)}
                        </span>
                    )}
                </>
            )}
            {m.caption && (
                <span className="absolute bottom-0 inset-x-0 px-2.5 py-1.5 bg-gradient-to-t from-black/80 to-transparent text-[11px] text-white text-left truncate opacity-0 group-hover:opacity-100 transition">
                    {m.caption}
                </span>
            )}
        </button>
    );
}

function Viewer({ items, index, onView, onIndex, onClose }) {
    const m = items[index];
    const mediaRef = useRef(null);
    const go = useCallback((d) => onIndex((index + d + items.length) % items.length), [index, items.length, onIndex]);

    // every photo/video shown here counts as a view (once per visit)
    useEffect(() => {
        onView(m.id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [m.id]);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowLeft") go(-1);
            if (e.key === "ArrowRight") go(1);
        };
        document.addEventListener("keydown", onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = overflow;
        };
    }, [go, onClose]);

    const playable = m.type === "video" && (m.source === "upload" || m.embedUrl);

    // rendered into <body> so the fixed site header can never cover it
    return createPortal(
        <div className="fixed inset-0 z-[1100] bg-black/95 flex flex-col text-white font-montserrat" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-sm text-white/60">
                    {index + 1} / {items.length}
                </span>
                <div className="flex items-center gap-2">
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
                className="relative flex-1 min-h-0 flex items-center justify-center px-4 sm:px-16"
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
                        className="w-full max-w-5xl aspect-video rounded bg-black"
                    />
                ) : isWebLink(m.url) ? (
                    <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-amber-400 hover:bg-amber-300 text-[#61090A] font-bold"
                    >
                        <ExternalLink className="w-5 h-5" /> Watch the video
                    </a>
                ) : null}
                {items.length > 1 && (
                    <button type="button" onClick={() => go(1)} aria-label="Next" className="absolute right-2 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20">
                        <ChevronRight className="w-6 h-6" />
                    </button>
                )}
            </div>

            <p className="p-4 min-h-[3.5rem] text-center text-sm text-white/80">{m.caption}</p>
        </div>,
        document.body
    );
}

// ---------- states ----------

function GridSkeleton() {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
            {[0, 1, 2].map((i) => (
                <div key={i} className="h-[320px] rounded-2xl bg-white/10" />
            ))}
        </div>
    );
}

function Placeholder({ title, text }) {
    return (
        <div className="relative rounded-2xl border border-white/15 bg-[#61090A] overflow-hidden shadow-2xl">
            {/* faded gallery skeleton behind the message */}
            <div aria-hidden className="grid grid-cols-2 md:grid-cols-4 gap-4 p-6 opacity-30">
                {[180, 240, 200, 260, 220, 170, 250, 190].map((h, i) => (
                    <div key={i} style={{ height: h }} className="rounded-xl bg-white/10" />
                ))}
            </div>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 bg-gradient-to-b from-[#61090A]/60 via-[#61090A]/90 to-[#61090A]/60">
                <Images className="w-14 h-14 text-amber-400 mb-5" />
                <h3 className="text-2xl md:text-3xl font-black uppercase tracking-wide text-white mb-3">{title}</h3>
                <p className="text-white/75 max-w-md leading-relaxed">{text}</p>
            </div>
        </div>
    );
}
