"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, AlertCircle, Calendar, CheckCircle, RefreshCw, Ticket } from "lucide-react";
import { auth } from "@/lib/firebase";
import { loginPath } from "@/services/auth";
import { downloadPrivateMediaOnClick, privateMediaLink } from "@/services/media";

async function fetchMyResponse(formId, responseId) {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return { unauthenticated: true };
  const token = await user.getIdToken();
  const res = await fetch("/api/tickets/response", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ formId, responseId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    throw err;
  }
  return { data };
}

const isHttpUrl = (v) => typeof v === "string" && /^https?:\/\//i.test(v);

function FileAnswer({ url }) {
  const [failed, setFailed] = useState(false);
  const link = privateMediaLink(url);
  if (failed || link["data-legacy-media"]) {
    return (
      <a {...link} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline break-all" onClick={downloadPrivateMediaOnClick}>
        View uploaded file
      </a>
    );
  }
  return (
    <div className="mt-1">
      <img
        src={link.href}
        alt="Uploaded file"
        className="rounded-lg max-w-full max-h-96 object-contain border border-gray-200"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function Answer({ item }) {
  const { value, type } = item;
  if (type === "file" && isHttpUrl(value)) return <FileAnswer url={value} />;
  if (Array.isArray(value)) {
    return (
      <ul className="list-disc pl-5 space-y-1">
        {value.map((v, i) => (
          <li key={i} className="break-words">
            {v}
          </li>
        ))}
      </ul>
    );
  }
  if (typeof value === "boolean") return <span>{value ? "Yes" : "No"}</span>;
  return <p className="whitespace-pre-wrap break-words">{String(value)}</p>;
}

const formatDate = (ms) => {
  if (!ms) return null;
  try {
    return new Date(ms).toLocaleString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return null;
  }
};

export default function MyTicketResponsePage() {
  const params = useParams();
  const router = useRouter();
  const formId = params?.formId;
  const responseId = params?.responseId;

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const backToTickets = () => router.push(`/form/${encodeURIComponent(formId)}?tickets=1`);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchMyResponse(formId, responseId);
      if (result.unauthenticated) {
        router.replace(loginPath());
        return;
      }
      setData(result.data);
    } catch (err) {
      setError({ message: err.message, notFound: err.status === 404 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (formId && responseId) load();
  }, [formId, responseId]);

  const submitted = formatDate(data?.submittedAt);

  return (
    <div className="min-h-screen bg-[#7E0C0E] px-4 pt-24 pb-12 font-montserrat">
      <div className="max-w-2xl mx-auto">
        <button onClick={backToTickets} className="flex items-center gap-3 text-white mb-6 hover:opacity-80">
          <ArrowLeft size={20} />
          <span className="font-medium">Back to my tickets</span>
        </button>

        {loading && (
          <div className="bg-white rounded-2xl shadow-2xl p-8 text-center">
            <div className="inline-block animate-spin rounded-full h-10 w-10 border-4 border-[#7E0C0E] border-t-transparent"></div>
            <p className="mt-3 text-gray-500 text-sm">Loading your response...</p>
          </div>
        )}

        {!loading && error && (
          <div className="bg-white rounded-2xl shadow-2xl p-8 text-center">
            <AlertCircle size={40} className={`${error.notFound ? "text-gray-400" : "text-red-500"} mx-auto mb-3`} />
            <h2 className="text-lg font-bold text-gray-900 mb-1">
              {error.notFound ? "Response not found" : "Could not load your response"}
            </h2>
            <p className="text-gray-500 text-sm mb-5">{error.message}</p>
            {error.notFound ? (
              <button
                onClick={backToTickets}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#7E0C0E] text-white rounded-lg hover:bg-[#9E1A1C]"
              >
                <ArrowLeft size={16} /> Back to my tickets
              </button>
            ) : (
              <button
                onClick={load}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#7E0C0E] text-white rounded-lg hover:bg-[#9E1A1C]"
              >
                <RefreshCw size={16} /> Try again
              </button>
            )}
          </div>
        )}

        {!loading && data && (
          <div className="space-y-4">
            {/* Form header card */}
            <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
              <div className="h-2 bg-[#7E0C0E]" />
              <div className="p-6">
                <h1 className="text-2xl font-bold text-gray-900 break-words">{data.formTitle}</h1>
                <p className="text-sm text-gray-500 mt-1">Your response</p>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4 text-sm text-gray-600">
                  {data.ticket && (
                    <span className="flex items-center gap-1.5">
                      <Ticket size={15} />
                      Ticket <span className="font-mono font-semibold text-gray-900">{data.ticket.code}</span>
                      {data.ticket.checkedIn && (
                        <span className="flex items-center gap-1 text-green-600 text-xs font-semibold ml-1">
                          <CheckCircle size={13} /> Checked in
                        </span>
                      )}
                    </span>
                  )}
                  {submitted && (
                    <span className="flex items-center gap-1.5">
                      <Calendar size={15} />
                      Submitted {submitted}
                    </span>
                  )}
                </div>
                {!data.ticket && (
                  <p className="text-xs text-gray-400 mt-3">
                    {data.declined
                      ? "A ticket could not be offered for this response."
                      : "No ticket has been issued for this response yet."}
                  </p>
                )}
              </div>
            </div>

            {/* One card per answered question, like a Google Form */}
            {data.items.length === 0 ? (
              <div className="bg-white rounded-2xl shadow-2xl p-8 text-center text-gray-500 text-sm">
                There are no answers to show for this response.
              </div>
            ) : (
              data.items.map((item) => (
                <div key={item.id} className="bg-white rounded-2xl shadow-2xl p-6">
                  <h2 className="text-sm font-medium text-gray-900 mb-3 break-words">
                    {item.label}
                    {item.required && <span className="text-red-500 ml-1">*</span>}
                  </h2>
                  <div className="text-gray-700 text-sm bg-gray-50 border border-gray-100 rounded-lg px-4 py-3">
                    <Answer item={item} />
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
