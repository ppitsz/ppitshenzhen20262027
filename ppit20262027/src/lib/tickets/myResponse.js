/*
  Pure helpers for "view my response for this ticket" (no Firebase imports, so they are easy to test).
*/

const NON_ANSWERABLE = ["info", "image", "page"];

// Firestore document ids can't contain "/" and "." / ".." are reserved, so reject those before touching the db.
export const isValidDocId = (id) =>
  typeof id === "string" && id.length > 0 && id.length <= 200 && !id.includes("/") && id !== "." && id !== "..";

// Questions are stored as an array, but older forms may hold an object keyed by index.
function questionList(form) {
  const raw = form?.questions;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : [];
  return list.filter((q) => q && typeof q === "object" && q.id && !NON_ANSWERABLE.includes(q.type));
}

const isAnswered = (v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);

// Only primitives and arrays of primitives are sent to the browser.
function cleanAnswer(v) {
  if (Array.isArray(v)) return v.filter((x) => ["string", "number", "boolean"].includes(typeof x)).map(String);
  if (["string", "number", "boolean"].includes(typeof v)) return v;
  return null;
}

/*
  The questions a response actually answered (in form order) with their answers.
  Answers to questions that were deleted from the form are dropped, unanswered questions are skipped.
*/
export function buildMyResponse(form, response) {
  const answers = response?.answers && typeof response.answers === "object" ? response.answers : {};
  const items = [];
  for (const q of questionList(form)) {
    const value = cleanAnswer(answers[q.id]);
    if (!isAnswered(value)) continue;
    items.push({
      id: String(q.id),
      label: String(q.label || q.id),
      type: String(q.type || "text"),
      required: !!q.required,
      value,
    });
  }
  const ts = response?.submittedAt;
  const submittedAt = ts?.toMillis ? ts.toMillis() : typeof ts === "number" ? ts : null;
  return { items, submittedAt };
}
