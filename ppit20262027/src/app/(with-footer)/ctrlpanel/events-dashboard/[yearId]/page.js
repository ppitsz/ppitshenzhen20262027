"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    ArrowLeft, Plus, ChevronUp, ChevronDown, Images, Film, Eye, EyeOff, Pencil, Trash2, CalendarDays, Check, X,
} from "lucide-react";
import {
    useEventYear, updateYear, deleteYear, addEvent, moveEvent, eventCover, countMedia, formatEventDate, yearStats,
    subscribeYearViews, formatViews,
} from "@/services/events";
import { Modal, StatusBadge, Field, inputCls, LoadingPanel, ErrorBanner, report } from "@/components/events/ui";
import EventEditor from "@/components/events/EventEditor";

export default function EventYearPage({ params }) {
    const { yearId } = use(params);
    const router = useRouter();
    const { year, error } = useEventYear(yearId);
    const [selectedId, setSelectedId] = useState(null);
    const [adding, setAdding] = useState(false);
    const [views, setViews] = useState({});

    useEffect(() => subscribeYearViews(yearId, setViews), [yearId]);

    // keep ?event=<id> in the URL so a refresh/shared link opens the same event
    useEffect(() => {
        const id = new URLSearchParams(window.location.search).get("event");
        if (id) setSelectedId(id);
    }, []);
    const select = (id) => {
        setSelectedId(id);
        const url = new URL(window.location.href);
        url.searchParams.set("event", id);
        window.history.replaceState(window.history.state, "", url);
    };

    if (year === undefined) return <LoadingPanel />;
    if (!year) {
        return (
            <div className="text-center text-white py-24 font-montserrat">
                <p className="text-xl mb-4">This year term doesn&apos;t exist (it may have been deleted).</p>
                <Link href="/ctrlpanel/events-dashboard" className="text-purple-400 hover:underline">
                    Back to Events
                </Link>
            </div>
        );
    }

    const selected = year.events.find((e) => e.id === selectedId) || year.events[0] || null;
    const published = year.status === "published";
    const stats = yearStats(year);

    const handleDeleteYear = () => {
        if (!confirm(`Delete the ${year.label} term and everything in it? This cannot be undone.`)) return;
        router.push("/ctrlpanel/events-dashboard");
        report(deleteYear(year.id));
    };

    return (
        <div className="text-white font-montserrat">
            <Link
                href="/ctrlpanel/events-dashboard"
                className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white mb-4"
            >
                <ArrowLeft className="w-4 h-4" /> All year terms
            </Link>

            {/* Year header */}
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div className="min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                        <h1 className="text-3xl md:text-4xl font-black">PPITSZ {year.label}</h1>
                        <StatusBadge published={published} />
                    </div>
                    <ThemeEditor year={year} />
                    <p className="text-sm text-gray-500 mt-1">
                        {stats.events} event{stats.events === 1 ? "" : "s"} · {stats.photos} photos · {stats.videos} videos
                    </p>
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => report(updateYear(year.id, { status: published ? "draft" : "published" }))}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-semibold transition ${
                            published ? "bg-[#2a2a2a] hover:bg-gray-700" : "bg-green-700 hover:bg-green-600"
                        }`}
                    >
                        {published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        {published ? "Unpublish term" : "Publish term"}
                    </button>
                    <button
                        type="button"
                        onClick={handleDeleteYear}
                        title="Delete term"
                        aria-label="Delete term"
                        className="p-2.5 rounded-lg text-red-400 bg-[#2a2a2a] hover:bg-red-950/60"
                    >
                        <Trash2 className="w-5 h-5" />
                    </button>
                </div>
            </div>

            <ErrorBanner error={error} />
            {published && year.events.length > 0 && year.events.every((e) => e.status !== "published") && (
                <p className="mb-6 p-3 rounded-lg bg-yellow-950/40 border border-yellow-800 text-yellow-100 text-sm">
                    This term is published, but none of its events are, so the website shows it as empty. Publish the events that are ready.
                </p>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-[18rem_minmax(0,1fr)] gap-6 items-start">
                {/* Event list */}
                <aside className="bg-[#1f1f1f] border border-gray-700 rounded-xl overflow-hidden lg:sticky lg:top-24">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
                        <h2 className="font-bold text-sm uppercase tracking-wider text-gray-300">Events</h2>
                        <button
                            type="button"
                            onClick={() => setAdding(true)}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-purple-300 hover:text-purple-200"
                        >
                            <Plus className="w-4 h-4" /> Add
                        </button>
                    </div>

                    {year.events.length === 0 ? (
                        <div className="p-6 text-center text-sm text-gray-500">
                            <CalendarDays className="w-8 h-8 mx-auto mb-2 text-gray-600" />
                            No events in this term yet.
                        </div>
                    ) : (
                        <ul className="max-h-[70vh] overflow-y-auto divide-y divide-gray-800">
                            {year.events.map((e, i) => {
                                const active = selected?.id === e.id;
                                const cover = eventCover(e, { thumb: true });
                                const c = countMedia(e.media);
                                return (
                                    <li key={e.id} className={`group flex items-center gap-2 pr-1 ${active ? "bg-purple-600/20" : "hover:bg-[#262626]"}`}>
                                        <button
                                            type="button"
                                            onClick={() => select(e.id)}
                                            className={`flex-1 min-w-0 flex items-center gap-3 p-3 text-left border-l-4 ${
                                                active ? "border-purple-500" : "border-transparent"
                                            }`}
                                        >
                                            <div className="w-12 h-12 shrink-0 rounded-md overflow-hidden bg-black/40 border border-gray-700 flex items-center justify-center">
                                                {cover ? (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img src={cover} alt="" loading="lazy" className="w-full h-full object-cover" />
                                                ) : (
                                                    <Images className="w-5 h-5 text-gray-600" />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-semibold text-sm truncate flex items-center gap-1.5">
                                                    <span
                                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${e.status === "published" ? "bg-green-400" : "bg-yellow-400"}`}
                                                        title={e.status === "published" ? "Published" : "Draft"}
                                                    />
                                                    <span className="truncate">{e.title}</span>
                                                </div>
                                                <div className="text-xs text-gray-500 truncate">
                                                    {formatEventDate(e.date) || "No date"}
                                                </div>
                                                <div className="text-xs text-gray-500 flex gap-2">
                                                    <span className="inline-flex items-center gap-0.5"><Images className="w-3 h-3" /> {c.photos}</span>
                                                    <span className="inline-flex items-center gap-0.5"><Film className="w-3 h-3" /> {c.videos}</span>
                                                    <span className="inline-flex items-center gap-0.5"><Eye className="w-3 h-3" /> {formatViews(views[e.id]?.total || 0)}</span>
                                                </div>
                                            </div>
                                        </button>
                                        <div className="flex flex-col opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                                            <button
                                                type="button"
                                                disabled={i === 0}
                                                onClick={() => report(moveEvent(year.id, e.id, -1))}
                                                title="Move up"
                                                aria-label="Move up"
                                                className="p-1 rounded text-gray-400 hover:text-white hover:bg-gray-700 disabled:opacity-20"
                                            >
                                                <ChevronUp className="w-4 h-4" />
                                            </button>
                                            <button
                                                type="button"
                                                disabled={i === year.events.length - 1}
                                                onClick={() => report(moveEvent(year.id, e.id, 1))}
                                                title="Move down"
                                                aria-label="Move down"
                                                className="p-1 rounded text-gray-400 hover:text-white hover:bg-gray-700 disabled:opacity-20"
                                            >
                                                <ChevronDown className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <div className="p-3 border-t border-gray-700">
                        <button
                            type="button"
                            onClick={() => setAdding(true)}
                            className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg border border-dashed border-gray-600 text-gray-400 hover:text-purple-300 hover:border-purple-500 text-sm font-semibold"
                        >
                            <Plus className="w-4 h-4" /> New event
                        </button>
                    </div>
                </aside>

                {/* Selected event */}
                <main className="min-w-0">
                    {selected ? (
                        <EventEditor key={selected.id} yearId={year.id} event={selected} views={views[selected.id]} />
                    ) : (
                        <div className="text-center py-24 px-6 bg-[#1f1f1f] border border-dashed border-gray-600 rounded-xl">
                            <CalendarDays className="w-12 h-12 mx-auto text-gray-600 mb-3" />
                            <p className="text-gray-400 mb-4">Add the first event of {year.label} to start uploading photos and videos.</p>
                            <button
                                type="button"
                                onClick={() => setAdding(true)}
                                className="inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-500 px-4 py-2 rounded-lg font-semibold"
                            >
                                <Plus className="w-4 h-4" /> New event
                            </button>
                        </div>
                    )}
                </main>
            </div>

            {adding && (
                <NewEventModal
                    onClose={() => setAdding(false)}
                    onCreate={async (fields) => {
                        try {
                            const e = await addEvent(year.id, fields);
                            select(e.id);
                            setAdding(false);
                        } catch (err) {
                            alert(err.message);
                        }
                    }}
                />
            )}
        </div>
    );
}

function ThemeEditor({ year }) {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(year.theme);

    if (!editing) {
        return (
            <button
                type="button"
                onClick={() => {
                    setValue(year.theme);
                    setEditing(true);
                }}
                className="group inline-flex items-center gap-2 text-purple-200 hover:text-white text-sm"
            >
                {year.theme ? <span className="italic">“{year.theme}”</span> : <span className="text-gray-500">Add cabinet name / theme</span>}
                <Pencil className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100" />
            </button>
        );
    }

    const save = () => {
        report(updateYear(year.id, { theme: value }));
        setEditing(false);
    };

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                save();
            }}
            className="flex items-center gap-1"
        >
            <input
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
                placeholder="Cabinet name / theme"
                className={`${inputCls} max-w-xs py-1`}
            />
            <button type="submit" aria-label="Save" className="p-1.5 rounded-lg text-green-400 hover:bg-gray-700">
                <Check className="w-4 h-4" />
            </button>
            <button type="button" aria-label="Cancel" onClick={() => setEditing(false)} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-700">
                <X className="w-4 h-4" />
            </button>
        </form>
    );
}

function NewEventModal({ onClose, onCreate }) {
    const [title, setTitle] = useState("");
    const [date, setDate] = useState("");
    const [location, setLocation] = useState("");

    return (
        <Modal title="New event" onClose={onClose}>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    if (title.trim()) onCreate({ title: title.trim(), date, location: location.trim() });
                }}
                className="space-y-4"
            >
                <Field label="Event name" htmlFor="ev-title">
                    <input
                        id="ev-title"
                        autoFocus
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Welcoming Party"
                        className={inputCls}
                    />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Date" hint="(optional)" htmlFor="ev-date">
                        <input id="ev-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} [color-scheme:dark]`} />
                    </Field>
                    <Field label="Location" hint="(optional)" htmlFor="ev-loc">
                        <input id="ev-loc" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. CUHK-SZ" className={inputCls} />
                    </Field>
                </div>
                <p className="text-xs text-gray-500">You can add a description, links, photos and videos after creating it.</p>
                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-[#2a2a2a] hover:bg-gray-700">
                        Cancel
                    </button>
                    <button type="submit" disabled={!title.trim()} className="px-5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 font-semibold disabled:opacity-40">
                        Create event
                    </button>
                </div>
            </form>
        </Modal>
    );
}
