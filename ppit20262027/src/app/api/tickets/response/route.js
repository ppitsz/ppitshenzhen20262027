import { NextResponse } from "next/server";
import { adminDb, requireUser, HttpError } from "@/lib/tickets/server";
import { eventFromForm } from "@/lib/tickets/assets";
import { buildMyResponse, isValidDocId } from "@/lib/tickets/myResponse";

export const maxDuration = 30;

const NOT_FOUND = "We could not find that response.";

/*
  POST { formId, responseId }
  The logged-in user's own answers for one response, so they can tell which ticket belongs to which
  registration on multi-response forms. Anyone else's response, or one that does not exist, gets the same 404.
*/
export async function POST(req) {
  try {
    const authUser = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const { formId, responseId } = body || {};
    if (!isValidDocId(formId) || !isValidDocId(responseId)) throw new HttpError(400, "Missing formId or responseId");

    const db = adminDb();
    const formRef = db.collection("forms").doc(formId);
    const [formSnap, responseSnap, ticketSnap] = await Promise.all([
      formRef.get(),
      formRef.collection("responses").doc(responseId).get(),
      db.collection("tickets").where("formId", "==", formId).where("responseId", "==", responseId).limit(1).get(),
    ]);

    const form = formSnap.data();
    if (!form?.ticket?.enabled) throw new HttpError(404, "This form does not issue tickets.");

    const response = responseSnap.data();
    if (!response || response.submittedBy !== authUser.uid) throw new HttpError(404, NOT_FOUND);

    const ticket = ticketSnap.empty ? null : ticketSnap.docs[0].data();
    const { items, submittedAt } = buildMyResponse(form, response);
    const event = eventFromForm(form);

    return NextResponse.json(
      {
        formTitle: form.title || event.eventName,
        eventName: event.eventName,
        submittedAt,
        // Only expose the ticket if it really belongs to this user
        ticket: ticket && ticket.uid === authUser.uid ? { code: ticket.code, checkedIn: ticket.checkedIn === true } : null,
        declined: response.ticketDeclined === true,
        items,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[tickets/response]", err);
    return NextResponse.json({ error: "Something went wrong loading your response." }, { status: 500 });
  }
}
