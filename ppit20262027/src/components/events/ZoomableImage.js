"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";

const MIN = 1;
const MAX = 5;
const STEP = 1.5;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * A photo filling its parent that can be zoomed (mouse wheel, pinch, double-click/tap, +/− buttons)
 * and dragged around while zoomed. Give it key={photo.id} so it resets for every photo.
 * onBackgroundClick fires for a click beside the photo when it isn't zoomed (e.g. to close a viewer).
 */
export default function ZoomableImage({ src, alt = "", onBackgroundClick }) {
    const boxRef = useRef(null);
    const imgRef = useRef(null);
    const [view, setView] = useState({ s: 1, x: 0, y: 0 });
    const viewRef = useRef(view);
    viewRef.current = view;
    const pointers = useRef(new Map());
    const gesture = useRef(null);
    const moved = useRef(false);

    // keep the zoomed photo covering the screen instead of drifting away
    const fit = useCallback((s, x, y) => {
        const box = boxRef.current?.getBoundingClientRect();
        const img = imgRef.current;
        if (!box || !img) return { s, x, y };
        const maxX = Math.max(0, (img.offsetWidth * s - box.width) / 2);
        const maxY = Math.max(0, (img.offsetHeight * s - box.height) / 2);
        return { s, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
    }, []);

    /** Zoom to scale `next`, keeping the point (px, py) (relative to the box centre) under the finger/cursor. */
    const zoomAt = useCallback(
        (next, px = 0, py = 0, from = viewRef.current) => {
            const s = clamp(next, MIN, MAX);
            if (s === MIN) return setView({ s: 1, x: 0, y: 0 });
            setView(fit(s, px - (s * (px - from.x)) / from.s, py - (s * (py - from.y)) / from.s));
        },
        [fit]
    );

    const relative = (clientX, clientY) => {
        const r = boxRef.current.getBoundingClientRect();
        return [clientX - r.left - r.width / 2, clientY - r.top - r.height / 2];
    };

    // wheel needs a non-passive listener to stop the page from scrolling
    useEffect(() => {
        const box = boxRef.current;
        const onWheel = (e) => {
            e.preventDefault();
            const [px, py] = relative(e.clientX, e.clientY);
            zoomAt(viewRef.current.s * Math.exp(-e.deltaY * 0.0015), px, py);
        };
        box.addEventListener("wheel", onWheel, { passive: false });
        return () => box.removeEventListener("wheel", onWheel);
    }, [zoomAt]);

    const onPointerDown = (e) => {
        boxRef.current.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
        moved.current = false;
        const pts = [...pointers.current.values()];
        if (pts.length === 2) {
            const [[ax, ay], [bx, by]] = pts;
            gesture.current = {
                pinch: true,
                dist: Math.hypot(bx - ax, by - ay) || 1,
                mid: relative((ax + bx) / 2, (ay + by) / 2),
                start: viewRef.current,
            };
        } else {
            gesture.current = { pinch: false, last: [e.clientX, e.clientY] };
        }
    };

    const onPointerMove = (e) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
        const g = gesture.current;
        if (!g) return;
        if (g.pinch && pointers.current.size === 2) {
            const [[ax, ay], [bx, by]] = [...pointers.current.values()];
            moved.current = true;
            zoomAt((g.start.s * Math.hypot(bx - ax, by - ay)) / g.dist, g.mid[0], g.mid[1], g.start);
        } else if (!g.pinch) {
            const dx = e.clientX - g.last[0];
            const dy = e.clientY - g.last[1];
            if (Math.abs(dx) + Math.abs(dy) > 2) moved.current = true;
            g.last = [e.clientX, e.clientY];
            const v = viewRef.current;
            if (v.s > 1) setView(fit(v.s, v.x + dx, v.y + dy));
        }
    };

    const onPointerUp = (e) => {
        pointers.current.delete(e.pointerId);
        if (pointers.current.size === 1) {
            // one finger left after a pinch: continue as a drag from here
            gesture.current = { pinch: false, last: [...pointers.current.values()][0] };
        } else if (!pointers.current.size) {
            gesture.current = null;
        }
    };

    const onDoubleClick = (e) => {
        const [px, py] = relative(e.clientX, e.clientY);
        viewRef.current.s > 1 ? setView({ s: 1, x: 0, y: 0 }) : zoomAt(2.5, px, py);
    };

    const onClick = (e) => {
        if (!moved.current && viewRef.current.s === 1 && e.target === boxRef.current) onBackgroundClick?.();
    };

    const zoomed = view.s > 1;

    return (
        <div
            ref={boxRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={onDoubleClick}
            onClick={onClick}
            className={`relative w-full h-full flex items-center justify-center overflow-hidden select-none touch-none ${
                zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
            }`}
        >
            <img
                ref={imgRef}
                src={src}
                alt={alt}
                draggable={false}
                style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
                className={`max-w-full max-h-full object-contain rounded will-change-transform ${
                    gesture.current ? "" : "transition-transform duration-150"
                }`}
            />

            <div
                className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-full bg-black/70 border border-white/15 p-1 text-white"
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
            >
                <button type="button" onClick={() => zoomAt(view.s / STEP)} disabled={!zoomed} aria-label="Zoom out" title="Zoom out" className="p-2 rounded-full hover:bg-white/15 disabled:opacity-30">
                    <ZoomOut className="w-4 h-4" />
                </button>
                <span className="w-12 text-center text-xs tabular-nums">{Math.round(view.s * 100)}%</span>
                <button type="button" onClick={() => zoomAt(view.s * STEP)} disabled={view.s >= MAX} aria-label="Zoom in" title="Zoom in" className="p-2 rounded-full hover:bg-white/15 disabled:opacity-30">
                    <ZoomIn className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setView({ s: 1, x: 0, y: 0 })} disabled={!zoomed} aria-label="Fit to screen" title="Fit to screen" className="p-2 rounded-full hover:bg-white/15 disabled:opacity-30">
                    <Maximize2 className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}

/** Puts a <video> or <iframe> in fullscreen (iPhone Safari only supports it on <video>). */
export function enterFullscreen(el) {
    if (!el) return;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    else if (el.webkitEnterFullscreen) el.webkitEnterFullscreen();
}
