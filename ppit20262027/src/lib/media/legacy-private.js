export function legacyPrivateUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  return /^https:\/\/res\.cloudinary\.com\/dfcheu2em\/(?:image|raw|video)\/upload\/v\d+\/(?:Form|oprec_documents|emails)\/[^/?#\s\\]+$/.test(value)
    ? value : null;
}
