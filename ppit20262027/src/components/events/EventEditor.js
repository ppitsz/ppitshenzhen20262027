"use client";

import { useState } from "react";
import { Eye, EyeOff, Trash2, MapPin, CalendarDays, Link2, Plus, X, Save, ChevronDown, Images, Film } from "lucide-react";
import { updateEvent, deleteEvent, eventCover, countMedia, formatEventDate, formatViews } from "@/services/events";
import { StatusBadge, Field, inputCls, report } from "./ui";
import MediaManager from "./MediaManager";

const DESCRIPTION_MAX = 400;

export default function EventEditor({ yearId, event, views }) {
    const totalViews = views?.total || 0;
    const published = event.status === "published";
    const cover = eventCover(event);
    const c = countMedia(event.media);

    const handleDelete = () => {
        const what = event.media.length ? ` and its ${c.photos} photos and ${c.videos} videos` : "";
        if (!confirm(`Delete "${event.title}"${what}? This cannot be undone.`)) return;
        report(deleteEvent(yearId, event.id));
    };

    return (
        <div className="space-y-6">
            {/* Event hero */}
            <div className="relative rounded-xl overflow-hidden border border-gray-700 bg-gradient-to-br from-[#3a1d4f] via-[#2a1630] to-[#1a1a1a]">
                {cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="" className="absolute inset-0 w-full h-full object-cover opacity-40" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/10" />
                <div className="relative p-6 pt-16 flex flex-wrap items-end justify-between gap-4">
                    <div className="min-w-0">
                        <StatusBadge published={published} />
                        <h2 className="text-2xl md:text-3xl font-black mt-2 break-words">{event.title}</h2>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-300 mt-1">
                            {event.date && (
                                <span className="inline-flex items-center gap-1.5"><CalendarDays className="w-4 h-4" /> {formatEventDate(event.date)}</span>
                            )}
                            {event.location && (
                                <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4" /> {event.location}</span>
                            )}
                            <span className="inline-flex items-center gap-1.5"><Images className="w-4 h-4" /> {c.photos} photos</span>
                            <span className="inline-flex items-center gap-1.5"><Film className="w-4 h-4" /> {c.videos} videos</span>
                            <span className="inline-flex items-center gap-1.5" title="Photo and video opens on the website, once per item per visit">
                                <Eye className="w-4 h-4" /> {formatViews(totalViews)} view{totalViews === 1 ? "" : "s"}
                            </span>
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => report(updateEvent(yearId, event.id, { status: published ? "draft" : "published" }))}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition ${
                                published ? "bg-black/50 hover:bg-black/70 border border-gray-600" : "bg-green-700 hover:bg-green-600"
                            }`}
                        >
                            {published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            {published ? "Unpublish" : "Publish"}
                        </button>
                        <button
                            type="button"
                            onClick={handleDelete}
                            title="Delete event"
                            aria-label="Delete event"
                            className="p-2 rounded-lg text-red-300 bg-black/50 hover:bg-red-950/80 border border-gray-600"
                        >
                            <Trash2 className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>

            <DetailsCard yearId={yearId} event={event} />

            <MediaManager yearId={yearId} event={event} views={views} />
        </div>
    );
}

function DetailsCard({ yearId, event }) {
    const initial = () => ({
        title: event.title,
        date: event.date,
        location: event.location,
        description: event.description,
        links: event.links,
    });
    const [form, setForm] = useState(initial);
    const [open, setOpen] = useState(!event.description && event.media.length === 0);
    const [saved, setSaved] = useState(false);
    const [saving, setSaving] = useState(false);

    const dirty = JSON.stringify(form) !== JSON.stringify(initial());
    const set = (patch) => {
        setForm((f) => ({ ...f, ...patch }));
        setSaved(false);
    };
    const setLink = (id, patch) => set({ links: form.links.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

    const save = async (e) => {
        e.preventDefault();
        const clean = {
            title: form.title.trim() || "Untitled event",
            date: form.date,
            location: form.location.trim(),
            description: form.description.trim(),
            links: form.links.filter((l) => l.url.trim()).map((l) => ({ ...l, label: l.label.trim() || "Link", url: l.url.trim() })),
        };
        setSaving(true);
        try {
            await updateEvent(yearId, event.id, clean);
            setForm(clean);
            setSaved(true);
        } catch (err) {
            alert(err.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={save} className="bg-[#1f1f1f] border border-gray-700 rounded-xl">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="w-full flex items-center justify-between px-5 py-4 text-left"
                aria-expanded={open}
            >
                <span className="font-bold">
                    Event details
                    {dirty && <span className="ml-2 text-xs font-semibold text-yellow-400">● unsaved changes</span>}
                    {!dirty && saved && <span className="ml-2 text-xs font-semibold text-green-400">✓ saved</span>}
                </span>
                <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>

            {open && (
                <div className="px-5 pb-5 space-y-4 border-t border-gray-700 pt-4">
                    <Field label="Event name" htmlFor="d-title">
                        <input id="d-title" value={form.title} onChange={(e) => set({ title: e.target.value })} className={inputCls} />
                    </Field>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Date" htmlFor="d-date">
                            <input id="d-date" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} className={`${inputCls} [color-scheme:dark]`} />
                        </Field>
                        <Field label="Location" htmlFor="d-loc">
                            <input id="d-loc" value={form.location} onChange={(e) => set({ location: e.target.value })} placeholder="e.g. CUHK-SZ" className={inputCls} />
                        </Field>
                    </div>
                    <Field label="Description" hint={`(${form.description.length}/${DESCRIPTION_MAX})`} htmlFor="d-desc">
                        <textarea
                            id="d-desc"
                            rows={3}
                            maxLength={DESCRIPTION_MAX}
                            value={form.description}
                            onChange={(e) => set({ description: e.target.value })}
                            placeholder="A short description shown above the gallery."
                            className={`${inputCls} resize-y`}
                        />
                    </Field>

                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-sm text-gray-300">
                                Download / external links <span className="text-gray-500">(e.g. full-resolution photos on Drive)</span>
                            </span>
                        </div>
                        <div className="space-y-2">
                            {form.links.map((l) => (
                                <div key={l.id} className="flex gap-2">
                                    <input
                                        value={l.label}
                                        onChange={(e) => setLink(l.id, { label: e.target.value })}
                                        placeholder="Label"
                                        aria-label="Link label"
                                        className={`${inputCls} w-40 shrink-0`}
                                    />
                                    <div className="relative flex-1">
                                        <Link2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                                        <input
                                            value={l.url}
                                            onChange={(e) => setLink(l.id, { url: e.target.value })}
                                            placeholder="https://…"
                                            aria-label="Link URL"
                                            className={`${inputCls} pl-9`}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => set({ links: form.links.filter((x) => x.id !== l.id) })}
                                        aria-label="Remove link"
                                        className="p-2 rounded-lg text-gray-400 hover:text-red-300 hover:bg-gray-700"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            ))}
                            <button
                                type="button"
                                onClick={() => set({ links: [...form.links, { id: Math.random().toString(36).slice(2), label: "", url: "" }] })}
                                className="inline-flex items-center gap-1.5 text-sm text-purple-300 hover:text-purple-200 font-semibold"
                            >
                                <Plus className="w-4 h-4" /> Add link
                            </button>
                        </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            disabled={!dirty}
                            onClick={() => setForm(initial())}
                            className="px-4 py-2 rounded-lg bg-[#2a2a2a] hover:bg-gray-700 text-sm disabled:opacity-40"
                        >
                            Discard
                        </button>
                        <button
                            type="submit"
                            disabled={!dirty || saving}
                            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 font-semibold text-sm disabled:opacity-40"
                        >
                            <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save details"}
                        </button>
                    </div>
                </div>
            )}
        </form>
    );
}
