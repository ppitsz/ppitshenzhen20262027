const storagePathPattern = /^(email-attachments|emails)\/([^/\\]+)$/;
const mediaUrlPattern = /^(?:https:\/\/(?:www\.)?ppitshenzhen\.org)?\/media\/(email-attachments|emails)\/([^/?#]+)$/;
const mediaPrefix = /^(?:https:\/\/(?:www\.)?ppitshenzhen\.org)?\/media\//;

export function resolveAttachmentStoragePath(file) {
    const explicit = file.storagePath;
    const urls = [file.url, file.cloudinaryUrl];
    const paths = urls.flatMap((url) => {
        if (typeof url !== "string") return [];
        const match = mediaUrlPattern.exec(url);
        if (!match) {
            if (mediaPrefix.test(url)) throw new Error("Invalid attachment media URL.");
            return [];
        }
        return [`${match[1]}/${decodeURIComponent(match[2])}`];
    });
    if (explicit != null) paths.push(explicit);
    if (!paths.length) return null;

    for (const path of paths) {
        const match = typeof path === "string" && storagePathPattern.exec(path);
        if (!match || [".", ".."].includes(match[2]) || /[\u0000-\u001f\u007f]/.test(match[2]) || path !== paths[0]) {
            throw new Error("Invalid or conflicting attachment storage path.");
        }
    }
    return paths[0];
}
