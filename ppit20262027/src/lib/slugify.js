/* "Welcoming Party!" → "welcoming-party" (used in event URLs; safe on the server and in the browser). */
export function slugify(text = "") {
    return text
        .toString()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80);
}

/*
 * Storage folder name of an event, from its title as the admin typed it:
 * "Welcoming Party" → "Welcoming-Party", "harmoni party" → "harmoni-party" (like events/2526/…).
 */
export function folderName(title = "") {
    return (
        title
            .toString()
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^A-Za-z0-9\s_-]/g, "")
            .trim()
            .replace(/\s+/g, "-")
            .replace(/-+/g, "-")
            .replace(/^[-_]+|[-_]+$/g, "")
            .slice(0, 80) || "event"
    );
}

/* Part of an uploaded file's name taken from its original name: "IMG 1234 (2).JPG" → "IMG_1234_2". */
export function fileStem(name = "") {
    return (
        name
            .replace(/\.[^.]+$/, "")
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^A-Za-z0-9_-]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 60) || "file"
    );
}

/* Folder name that no other event of the same term uses (case-insensitive): "Party", "Party-2", … */
export function uniqueFolderName(title, takenFolders = []) {
    const taken = new Set(takenFolders.filter(Boolean).map((f) => f.toLowerCase()));
    const base = folderName(title);
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-${i}`;
    return name;
}
