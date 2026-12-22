"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Plus, Images, Film, Trash2, Eye, EyeOff, ChevronRight, FolderOpen, FolderTree, History, Loader2, Zap } from "lucide-react";
import {
    useEventYears, createYear, updateYear, deleteYear, yearStats, eventCover, termFromStartYear, importLegacyEvents, LEGACY_YEAR_IDS,
    needsTidy, tidyStorage, countPhotosWithoutPreview, makeMissingPreviews,
} from "@/services/events";
import { Modal, StatusBadge, LoadingPanel, ErrorBanner, report } from "@/components/events/ui";

export default function EventsDashboardPage() {
    const { years, error } = useEventYears();
    const [creating, setCreating] = useState(false);

    if (!years) return <LoadingPanel />;

    const totals = years.reduce(
        (acc, y) => {
            const s = yearStats(y);
            return { events: acc.events + s.events, photos: acc.photos + s.photos, videos: acc.videos + s.videos };
        },
        { events: 0, photos: 0, videos: 0 }
    );

    const handleDelete = (y) => {
        const s = yearStats(y);
        const what = s.events ? ` and its ${s.events} event${s.events === 1 ? "" : "s"} (${s.photos} photos, ${s.videos} videos)` : "";
        if (!confirm(`Delete the ${y.label} term${what}? This cannot be undone.`)) return;
        report(deleteYear(y.id));
    };

    return (
        <div className="text-white font-montserrat">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
                <div>
                    <h1 className="text-3xl md:text-4xl font-bold flex items-center gap-3">
                        <CalendarDays className="w-8 h-8 text-purple-400" /> Events
                    </h1>
                    <p className="text-gray-400 mt-1">
                        Photo &amp; video documentation for every event, grouped by year term. Shown on the Events tab of{" "}
                        <code>/news</code>.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setCreating(true)}
                    className="inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-500 px-5 py-3 rounded-lg font-semibold shadow-lg transition"
                >
                    <Plus className="w-5 h-5" /> New Year Term
                </button>
            </div>

            <ErrorBanner error={error} />
            <LegacyImportBanner years={years} />
            <TidyStorageBanner years={years} />
            <PreviewsBanner years={years} />

            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                {[
                    { label: "Year terms", value: years.length, color: "text-white" },
                    { label: "Events", value: totals.events, color: "text-purple-300" },
                    { label: "Photos", value: totals.photos, color: "text-sky-300" },
                    { label: "Videos", value: totals.videos, color: "text-pink-300" },
                ].map((s) => (
                    <div key={s.label} className="bg-[#1f1f1f] border border-gray-700 rounded-xl p-4">
                        <div className="text-gray-400 text-sm">{s.label}</div>
                        <div className={`text-3xl font-bold ${s.color}`}>{s.value}</div>
                    </div>
                ))}
            </div>

            {years.length === 0 ? (
                <div className="text-center py-20 px-6 bg-[#1f1f1f] border border-dashed border-gray-600 rounded-xl">
                    <FolderOpen className="w-12 h-12 mx-auto text-gray-600 mb-3" />
                    <p className="text-gray-400 mb-4">No year terms yet. Create one to start adding events.</p>
                    <button
                        type="button"
                        onClick={() => setCreating(true)}
                        className="inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-500 px-4 py-2 rounded-lg font-semibold"
                    >
                        <Plus className="w-4 h-4" /> New Year Term
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                    {years.map((y) => (
                        <YearCard key={y.id} year={y} onDelete={() => handleDelete(y)} />
                    ))}
                    <button
                        type="button"
                        onClick={() => setCreating(true)}
                        className="min-h-[280px] rounded-xl border-2 border-dashed border-gray-700 hover:border-purple-500 hover:bg-purple-950/20 text-gray-500 hover:text-purple-300 flex flex-col items-center justify-center gap-2 transition"
                    >
                        <Plus className="w-8 h-8" />
                        <span className="font-semibold">Add year term</span>
                    </button>
                </div>
            )}

            {creating && <NewYearModal existing={years} onClose={() => setCreating(false)} />}
        </div>
    );
}

function YearCard({ year, onDelete }) {
    const stats = yearStats(year);
    const covers = year.events.map((e) => eventCover(e, { thumb: true })).filter(Boolean).slice(0, 3);
    const published = year.status === "published";
    const href = `/ctrlpanel/events-dashboard/${year.id}`;

    return (
        <div className="group bg-[#1f1f1f] border border-gray-700 hover:border-purple-500/70 rounded-xl overflow-hidden flex flex-col transition">
            {/* cover mosaic */}
            <Link href={href} className="relative h-40 bg-gradient-to-br from-[#3a1d4f] via-[#2a1630] to-[#1a1a1a] overflow-hidden">
                {covers.length > 0 ? (
                    <div className={`grid h-full gap-0.5 ${covers.length === 1 ? "grid-cols-1" : covers.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
                        {covers.map((src, i) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={i} src={src} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
                        ))}
                    </div>
                ) : (
                    <div className="absolute inset-0 flex items-center justify-center">
                        <Images className="w-10 h-10 text-white/15" />
                    </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                    <div>
                        <div className="text-xs uppercase tracking-[0.2em] text-white/60">PPITSZ</div>
                        <div className="text-2xl font-black">{year.label}</div>
                    </div>
                    <StatusBadge published={published} />
                </div>
            </Link>

            <div className="p-4 flex-1 flex flex-col">
                {year.theme && <p className="text-sm text-purple-200 italic mb-2 line-clamp-1">“{year.theme}”</p>}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-400 mb-3">
                    <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="w-4 h-4" /> {stats.events} event{stats.events === 1 ? "" : "s"}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <Images className="w-4 h-4" /> {stats.photos}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <Film className="w-4 h-4" /> {stats.videos}
                    </span>
                </div>
                {year.events.length > 0 && (
                    <p className="text-xs text-gray-500 line-clamp-2 mb-3">{year.events.map((e) => e.title).join(" · ")}</p>
                )}

                <div className="mt-auto flex items-center gap-1 pt-3 border-t border-gray-700/70">
                    <Link
                        href={href}
                        className="flex-1 inline-flex items-center gap-1 text-sm font-semibold text-purple-300 hover:text-purple-200"
                    >
                        Manage events <ChevronRight className="w-4 h-4" />
                    </Link>
                    <button
                        type="button"
                        title={published ? "Unpublish" : "Publish"}
                        aria-label={published ? "Unpublish" : "Publish"}
                        onClick={() => report(updateYear(year.id, { status: published ? "draft" : "published" }))}
                        className="p-2 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white"
                    >
                        {published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                        type="button"
                        title="Delete"
                        aria-label="Delete"
                        onClick={onDelete}
                        className="p-2 rounded-lg text-red-400 hover:bg-red-950/60"
                    >
                        <Trash2 className="w-4 h-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}

// Shown until the old /events pages' terms exist here: imports their events and migrated photos once.
function LegacyImportBanner({ years }) {
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(null);
    const missing = LEGACY_YEAR_IDS.filter((id) => !years.some((y) => y.id === id));
    if (!missing.length && !done) return null;

    const run = async () => {
        setBusy(true);
        try {
            setDone(await importLegacyEvents());
        } catch (err) {
            alert(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (done) {
        return (
            <div className="mb-6 p-4 rounded-lg bg-green-950/40 border border-green-800 text-green-100 text-sm">
                Imported {done.events} event{done.events === 1 ? "" : "s"} with {done.photos} photos. The term is still a draft: check
                it, then publish it to show it on the website.
            </div>
        );
    }

    const labels = missing.map((id) => termFromStartYear(2000 + Number(id.slice(0, 2))).label).join(", ");
    return (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-[#1f1f1f] border border-purple-700/60 text-sm">
            <div className="flex items-start gap-3">
                <History className="w-5 h-5 shrink-0 text-purple-300 mt-0.5" />
                <p className="text-gray-300">
                    <span className="font-semibold text-white">Import {labels} from the old Events pages.</span> Creates the term with its
                    events, descriptions, download links and the photos already in storage. Nothing is copied or deleted.
                </p>
            </div>
            <button
                type="button"
                disabled={busy}
                onClick={run}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 font-semibold disabled:opacity-50"
            >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} {busy ? "Importing…" : "Import"}
            </button>
        </div>
    );
}

// Shown while some event still has files loose in events/ (uploaded before each event had its own folder).
function TidyStorageBanner({ years }) {
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(null);
    if (!needsTidy(years) && !done) return null;

    const run = async () => {
        setBusy(true);
        try {
            setDone(await tidyStorage());
        } catch (err) {
            alert(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (done) {
        return (
            <div className="mb-6 p-4 rounded-lg bg-green-950/40 border border-green-800 text-green-100 text-sm">
                Storage tidied: moved {done.moved} file{done.moved === 1 ? "" : "s"} into their event folders.
                {done.failed > 0 && ` ${done.failed} item${done.failed === 1 ? "" : "s"} couldn't be moved (their files were missing) and kept their old links.`}
                {done.loose > 0 && ` ${done.loose} file${done.loose === 1 ? " is" : "s are"} still loose in events/ and not used by any event.`}
            </div>
        );
    }

    return (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-[#1f1f1f] border border-sky-700/60 text-sm">
            <div className="flex items-start gap-3">
                <FolderTree className="w-5 h-5 shrink-0 text-sky-300 mt-0.5" />
                <p className="text-gray-300">
                    <span className="font-semibold text-white">Tidy up storage.</span> Some uploads are still loose in the events folder.
                    This moves them into <code className="text-sky-200">events/&lt;term&gt;/&lt;Event-Name&gt;/</code> (thumbnails in{" "}
                    <code className="text-sky-200">thumbs/</code>) and updates their links. The website keeps working while it runs.
                </p>
            </div>
            <button
                type="button"
                disabled={busy}
                onClick={run}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-600 font-semibold disabled:opacity-50"
            >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} {busy ? "Moving files…" : "Tidy up"}
            </button>
        </div>
    );
}

// Shown while imported photos still have no thumbnail: until then every grid tile loads the full original.
function PreviewsBanner({ years }) {
    const [progress, setProgress] = useState(null); // { done, failed, total } while running
    const [result, setResult] = useState(null);
    const pending = countPhotosWithoutPreview(years);
    if (!pending && !progress && !result) return null;

    const run = async () => {
        setResult(null);
        setProgress({ done: 0, failed: 0, total: pending });
        try {
            setResult(await makeMissingPreviews(years, { onProgress: setProgress }));
        } catch (err) {
            alert(err.message);
        } finally {
            setProgress(null);
        }
    };

    if (result && !pending) {
        return (
            <div className="mb-6 p-4 rounded-lg bg-green-950/40 border border-green-800 text-green-100 text-sm">
                Made previews for {result.done} photo{result.done === 1 ? "" : "s"}. The event galleries now load the small versions.
            </div>
        );
    }

    return (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-[#1f1f1f] border border-amber-700/60 text-sm">
            <div className="flex items-start gap-3">
                <Zap className="w-5 h-5 shrink-0 text-amber-300 mt-0.5" />
                <p className="text-gray-300">
                    <span className="font-semibold text-white">
                        {pending} imported photo{pending === 1 ? " has" : "s have"} no preview yet,
                    </span>{" "}
                    so the website loads the full original for every tile. This makes the same small WebP versions new uploads get
                    (450 px thumbnail, 2048 px full view) in this browser. Keep this tab open while it runs; the originals are kept.
                    {result?.failed > 0 && (
                        <span className="block mt-1 text-amber-200">
                            {result.failed} photo{result.failed === 1 ? "" : "s"} failed (see the browser console). Run it again to retry them.
                        </span>
                    )}
                </p>
            </div>
            <button
                type="button"
                disabled={!!progress}
                onClick={run}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 font-semibold disabled:opacity-50"
            >
                {progress && <Loader2 className="w-4 h-4 animate-spin" />}
                {progress ? `${progress.done + progress.failed} / ${progress.total}` : "Make previews"}
            </button>
        </div>
    );
}

const FIRST_TERM_START = 2024; // oldest term offered: 2024–2025

// academic terms start around August: Dec 2026 → 2026 (2026–2027), Mar 2027 → 2026
function currentTermStart(date = new Date()) {
    return date.getMonth() >= 7 ? date.getFullYear() : date.getFullYear() - 1;
}

function NewYearModal({ existing, onClose }) {
    const taken = new Set(existing.map((y) => y.id));
    const current = currentTermStart();
    // terms from FIRST_TERM_START up to the current one; "+" adds future terms one at a time
    const [lastShown, setLastShown] = useState(() =>
        Math.max(current, ...existing.map((y) => y.startYear).filter((y) => y >= FIRST_TERM_START))
    );
    const options = Array.from({ length: lastShown - FIRST_TERM_START + 1 }, (_, i) => FIRST_TERM_START + i);
    const isFree = (y) => !taken.has(termFromStartYear(y).id);
    const [startYear, setStartYear] = useState(() =>
        isFree(current) ? current : options.find(isFree) ?? lastShown + 1
    );
    const addFutureTerm = () => {
        const next = lastShown + 1;
        setLastShown(next);
        setStartYear(next);
        setError("");
    };
    const [theme, setTheme] = useState("");
    const [error, setError] = useState("");
    const term = termFromStartYear(startYear);
    const exists = taken.has(term.id);

    const submit = async (e) => {
        e.preventDefault();
        try {
            await createYear({ startYear, theme });
            onClose();
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <Modal title="New year term" onClose={onClose}>
            <form onSubmit={submit} className="space-y-5">
                <div>
                    <label className="block text-sm text-gray-300 mb-2">Term</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {options.map((y) => {
                            const t = termFromStartYear(y);
                            const isTaken = taken.has(t.id);
                            const selected = y === startYear;
                            return (
                                <button
                                    key={y}
                                    type="button"
                                    disabled={isTaken}
                                    onClick={() => {
                                        setStartYear(y);
                                        setError("");
                                    }}
                                    className={`px-3 py-2 rounded-lg text-sm font-semibold border transition ${
                                        selected
                                            ? "bg-purple-600 border-purple-500 text-white"
                                            : isTaken
                                            ? "bg-transparent border-gray-800 text-gray-600 cursor-not-allowed line-through"
                                            : "bg-[#2a2a2a] border-gray-600 text-gray-200 hover:border-purple-500"
                                    }`}
                                >
                                    {t.label}
                                    {y === current && <span className="block text-[10px] font-normal opacity-70">current</span>}
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={addFutureTerm}
                            title={`Add ${termFromStartYear(lastShown + 1).label}`}
                            aria-label={`Add future term ${termFromStartYear(lastShown + 1).label}`}
                            className="px-3 py-2 rounded-lg border border-dashed border-gray-600 text-gray-400 hover:border-purple-500 hover:text-purple-300 inline-flex items-center justify-center gap-1 text-sm font-semibold"
                        >
                            <Plus className="w-4 h-4" /> {termFromStartYear(lastShown + 1).label}
                        </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-2">Crossed-out terms already exist. Use + to add a future term.</p>
                </div>

                <div>
                    <label className="block text-sm text-gray-300 mb-2" htmlFor="year-theme">
                        Cabinet name / theme <span className="text-gray-500">(optional)</span>
                    </label>
                    <input
                        id="year-theme"
                        value={theme}
                        onChange={(e) => setTheme(e.target.value)}
                        placeholder="e.g. Kabinet Harmoni"
                        className="w-full bg-[#2a2a2a] border border-gray-600 rounded-lg px-3 py-2 focus:outline-none focus:border-purple-500"
                    />
                </div>

                <div className="rounded-lg bg-black/30 border border-gray-700 p-3 text-sm text-gray-400">
                    Creates <span className="text-white font-semibold">PPITSZ {term.label}</span> as a draft. Add events to it, then
                    publish it when it&apos;s ready.
                </div>

                {error && <p className="text-sm text-red-300">{error}</p>}

                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-[#2a2a2a] hover:bg-gray-700">
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={exists}
                        className="px-5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 font-semibold disabled:opacity-40"
                    >
                        Create term
                    </button>
                </div>
            </form>
        </Modal>
    );
}
