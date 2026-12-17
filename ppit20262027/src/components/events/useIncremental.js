"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Shows a long list a page at a time: `count` items are rendered, and `count` grows by `page`
 * whenever the element given `sentinel` as its ref comes near the screen.
 * Changing `resetKey` (e.g. the event or a filter) starts again from the first page.
 */
export function useIncremental(total, { page = 24, resetKey } = {}) {
    const [count, setCount] = useState(page);
    useEffect(() => setCount(page), [resetKey, page]);

    const observer = useRef(null);
    // re-created after every page, so a sentinel that is still on screen loads the next page too
    const sentinel = useCallback(
        (node) => {
            observer.current?.disconnect();
            if (!node) return;
            observer.current = new IntersectionObserver(
                ([entry]) => entry.isIntersecting && setCount((c) => c + page),
                { rootMargin: "800px 0px" }
            );
            observer.current.observe(node);
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [page, count]
    );
    useEffect(() => () => observer.current?.disconnect(), []);

    return { count: Math.min(count, total), more: count < total, sentinel };
}
