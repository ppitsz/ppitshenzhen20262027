"use client";

import { useEffect } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";

/** Runs a save and shows an alert if it fails (the live data then simply stays as it was). */
export function report(promise) {
    return Promise.resolve(promise).catch((err) => {
        console.error(err);
        alert(err?.message || "Something went wrong. Please try again.");
    });
}

export function LoadingPanel({ text = "Loading events…" }) {
    return (
        <div className="flex items-center justify-center gap-3 py-24 text-gray-400 font-montserrat">
            <Loader2 className="w-5 h-5 animate-spin" /> {text}
        </div>
    );
}

export function ErrorBanner({ error }) {
    if (!error) return null;
    const denied = error.code === "permission-denied";
    return (
        <div className="mb-6 flex items-start gap-3 p-4 rounded-lg bg-red-950/50 border border-red-800 text-red-100 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-red-400 mt-0.5" />
            <p>
                <span className="font-semibold">Couldn&apos;t load the events.</span>{" "}
                {denied
                    ? "The database refused access. Check that you're signed in as an admin and that the Firestore rules for eventYears are in place."
                    : "Check your connection and refresh the page."}
            </p>
        </div>
    );
}

export function StatusBadge({ published }) {
    return (
        <span
            className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-full ${
                published ? "bg-green-900/70 text-green-300" : "bg-yellow-900/70 text-yellow-300"
            }`}
        >
            {published ? "Published" : "Draft"}
        </span>
    );
}

export function Modal({ title, onClose, children, wide = false }) {
    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);

    return (
        <div
            className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 font-montserrat"
            onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className={`w-full ${wide ? "max-w-2xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto bg-[#1f1f1f] border border-gray-700 rounded-xl shadow-2xl text-white`}
            >
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-700">
                    <h2 className="text-lg font-bold">{title}</h2>
                    <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-gray-700">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <div className="p-5">{children}</div>
            </div>
        </div>
    );
}

export function Field({ label, hint, children, htmlFor }) {
    return (
        <div>
            <label htmlFor={htmlFor} className="block text-sm text-gray-300 mb-1.5">
                {label} {hint && <span className="text-gray-500">{hint}</span>}
            </label>
            {children}
        </div>
    );
}

export const inputCls =
    "w-full bg-[#2a2a2a] border border-gray-600 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-500";
