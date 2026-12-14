"use client";
import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { loginPath } from "@/services/auth";
import { downloadPrivateMediaOnClick, privateMediaLink } from "@/services/media";
import { auth, db } from "../../../../../lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, updateDoc, Timestamp, deleteField } from "firebase/firestore";
import Link from "next/link";
import { VENUES, getVenueForApplicant } from "@/lib/interview_booking/constants";

// Must match the divisions used on the applicant form
const DIVISIONS = [
  { name: "Dana Usaha", code: "DU" },
  { name: "Departemen Olahraga", code: "DO" },
  { name: "Hubungan Masyarakat", code: "HM" },
  { name: "Informasi Teknologi", code: "IT" },
  { name: "Media Kreatif", code: "MK" },
  { name: "Perkembangan Karir & Akademik", code: "PKA" },
  { name: "Sosial Budaya", code: "SB" },
];

export default function ApplicationDetail() {
  const router = useRouter();
  const params = useParams();
  const uid = params.uid;

  const [application, setApplication] = useState(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [updating, setUpdating] = useState(false);

  // Interview edit state
  const [editingInterview, setEditingInterview] = useState(false);
  const [editDate, setEditDate] = useState("");
  const [editHour, setEditHour] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [savingInterview, setSavingInterview] = useState(false);

  // Acceptance flow state
  const [showAcceptBox, setShowAcceptBox] = useState(false);   // true after clicking Accept
  const [selectedDivision, setSelectedDivision] = useState(""); // chosen division
  const [confirmingAccept, setConfirmingAccept] = useState(false);
  const [savingAccept, setSavingAccept] = useState(false);

  // ─── MANUAL TOGGLES ───────────────────────────────────────────
  const showPersonalInfo = true;
  const showEducation = true;
  const showApplicationDetails = true;
  const showDocuments = true;
  const showTestAnswers = true;
  // ─────────────────────────────────────────────────────────────

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u) {
        setUser(u);
        const userRef = doc(db, "users", u.uid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists() && userSnap.data().admin === true) {
          setIsAdmin(true);
          await fetchApplication();
        } else {
          router.push("/");
        }
      } else {
        router.replace(loginPath());
      }
    });
    return () => unsub();
  }, [uid]);

  const fetchApplication = async () => {
    try {
      const appRef = doc(db, "applications", uid);
      const appSnap = await getDoc(appRef);
      if (appSnap.exists()) {
        const data = { id: appSnap.id, ...appSnap.data() };
        setApplication(data);

        if (data.interview) {
          setEditDate(data.interview.dayId || "");
          setEditHour(data.interview.hourLabel || "");
          setEditLocation(data.interview.location || "");
        }

        // Prefill the acceptance picker if already accepted
        if (data.acceptedAs) {
          setSelectedDivision(data.acceptedAs);
        }
      } else {
        setApplication(null);
      }
      setLoading(false);
    } catch (error) {
      console.error("Error fetching application:", error);
      setLoading(false);
    }
  };

  // ─── INTERVIEW OVERRIDE (unchanged) ──────────────────────────
  const saveInterviewOverride = async () => {
    if (!editDate || !editHour) {
      alert("Please fill in both date and time.");
      return;
    }
    setSavingInterview(true);
    try {
      const [hh, mm] = editHour.split(":").map(Number);
      const [yyyy, mo, dd] = editDate.split("-").map(Number);
      const scheduled = new Date(yyyy, mo - 1, dd, hh, mm || 0, 0, 0);

      const endHour = (hh + 1) % 24;
      const endLabel = `${String(endHour).padStart(2, "0")}:${String(mm || 0).padStart(2, "0")}`;

      const venueId = getVenueForApplicant(application);
      const venue = VENUES.find((v) => v.id === venueId);

      const existing = application.interview || {};
      const updatedInterview = {
        ...existing,
        dayId: editDate,
        hourLabel: editHour,
        endLabel,
        scheduledAt: Timestamp.fromDate(scheduled),
        venueId: venue?.id || existing.venueId || null,
        venueLabel: venue?.label || existing.venueLabel || null,
        location: editLocation || existing.location || venue?.label || "",
        status: existing.status || "scheduled",
        manuallyEdited: true,
        manuallyEditedAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      };

      const appRef = doc(db, "applications", uid);
      await updateDoc(appRef, {
        interview: updatedInterview,
        updatedAt: new Date().toISOString(),
      });

      await fetchApplication();
      setEditingInterview(false);
      alert("✅ Interview schedule updated.");
    } catch (error) {
      console.error("Error saving interview override:", error);
      alert("Failed to save. Please try again.");
    } finally {
      setSavingInterview(false);
    }
  };

  const clearInterview = async () => {
    const confirmed = window.confirm(
      `Clear the interview schedule for ${application.name}?\n\nThis removes the "interview" field entirely. The applicant will be able to book again (if the window is open).`
    );
    if (!confirmed) return;

    setSavingInterview(true);
    try {
      const appRef = doc(db, "applications", uid);
      await updateDoc(appRef, {
        interview: deleteField(),
        updatedAt: new Date().toISOString(),
      });
      await fetchApplication();
      setEditDate("");
      setEditHour("");
      setEditLocation("");
      alert("✅ Interview cleared.");
    } catch (error) {
      console.error("Error clearing interview:", error);
      alert("Failed to clear. Please try again.");
    } finally {
      setSavingInterview(false);
    }
  };

  // ─── ACCEPT FLOW ──────────────────────────────────────────────
  const beginAccept = () => {
    setSelectedDivision(application.acceptedAs || "");
    setShowAcceptBox(true);
    setConfirmingAccept(false);
  };

  const cancelAccept = () => {
    setShowAcceptBox(false);
    setConfirmingAccept(false);
    setSelectedDivision(application.acceptedAs || "");
  };

  const requestConfirmAccept = () => {
    if (!selectedDivision) {
      alert("Please pick a division first.");
      return;
    }
    setConfirmingAccept(true);
  };

  const commitAccept = async () => {
    setSavingAccept(true);
    try {
      const appRef = doc(db, "applications", uid);

      // Mark stage 3 as completed + set acceptedAs
      const updatedStageStatus = { ...application.stageStatus };
      updatedStageStatus[3] = "completed";

      await updateDoc(appRef, {
        stageStatus: updatedStageStatus,
        acceptedAs: selectedDivision,
        updatedAt: new Date().toISOString(),
      });

      await fetchApplication();
      setShowAcceptBox(false);
      setConfirmingAccept(false);
      alert(
        application.acceptedAs
          ? `✅ Division updated to "${selectedDivision}".`
          : `✅ ${application.name} accepted into "${selectedDivision}".`
      );
    } catch (error) {
      console.error("Error accepting applicant:", error);
      alert("Failed to save. Please try again.");
    } finally {
      setSavingAccept(false);
    }
  };

  // ─── STAGE STATUS ONLY ───────────────────────────────────────
  const updateStageStatusOnly = async (stageIndex, newStatus) => {
    const appRef = doc(db, "applications", uid);
    const updatedStageStatus = { ...application.stageStatus };
    updatedStageStatus[stageIndex] = newStatus;

    await updateDoc(appRef, {
      stageStatus: updatedStageStatus,
      updatedAt: new Date().toISOString(),
    });

    await fetchApplication();
  };

  const handleStageComplete = async (stageIndex) => {
    const stageLabel = getStageLabel(stageIndex);
    const confirmed = window.confirm(
      `Mark "${stageLabel}" as COMPLETED for ${application.name}?\n\nThis will also set the next stage to PENDING.`
    );
    if (!confirmed) return;

    setUpdating(true);
    try {
      const appRef = doc(db, "applications", uid);
      const updatedStageStatus = { ...application.stageStatus };

      updatedStageStatus[stageIndex] = "completed";

      if (stageIndex + 1 < 4 && updatedStageStatus[stageIndex + 1] !== "rejected") {
        updatedStageStatus[stageIndex + 1] = "pending";
      }

      for (let i = stageIndex + 2; i < 4; i++) {
        if (updatedStageStatus[i] !== "rejected") {
          updatedStageStatus[i] = "locked";
        }
      }

      await updateDoc(appRef, {
        stageStatus: updatedStageStatus,
        updatedAt: new Date().toISOString(),
      });

      await fetchApplication();
      alert(
        `✅ "${stageLabel}" marked as completed. "${getStageLabel(stageIndex + 1)}" is now pending.`
      );
    } catch (error) {
      console.error("Error updating stage:", error);
      alert("Failed to update stage. Please try again.");
    } finally {
      setUpdating(false);
    }
  };

  const handleReject = async () => {
    const currentStage = application.currentStage;
    const stageLabel = getStageLabel(currentStage);

    const confirmed = window.confirm(
      `Are you sure you want to REJECT ${application.name} at "${stageLabel}" stage?\n\nThis will mark the current stage as rejected while keeping previous stages as completed.\n\nThis action CANNOT be undone.`
    );
    if (!confirmed) return;

    setUpdating(true);
    try {
      const appRef = doc(db, "applications", uid);
      const updatedStageStatus = { ...application.stageStatus };
      updatedStageStatus[currentStage] = "rejected";

      await updateDoc(appRef, {
        stageStatus: updatedStageStatus,
        updatedAt: new Date().toISOString(),
      });

      await fetchApplication();
      alert(`✅ ${application.name} has been rejected at "${stageLabel}" stage.`);
    } catch (error) {
      console.error("Error rejecting applicant:", error);
      alert("Failed to reject applicant. Please try again.");
    } finally {
      setUpdating(false);
    }
  };

  const handleUnreject = async () => {
    let rejectedStageIndex = -1;
    for (let i = 0; i < 4; i++) {
      if (application.stageStatus?.[i] === "rejected") {
        rejectedStageIndex = i;
        break;
      }
    }
    if (rejectedStageIndex === -1) {
      alert("No rejected stage found.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to UNREJECT ${application.name}?\n\nThis will set "${getStageLabel(rejectedStageIndex)}" back to "completed".`
    );
    if (!confirmed) return;

    setUpdating(true);
    try {
      await updateStageStatusOnly(rejectedStageIndex, "completed");
      alert(`✅ ${application.name} has been unrejected.`);
    } catch (error) {
      console.error("Error unrejecting applicant:", error);
      alert("Failed to unreject applicant. Please try again.");
    } finally {
      setUpdating(false);
    }
  };

  const getStageLabel = (stageIndex) => {
    const labels = ["Form", "Written Test", "Interview", "Accepted", "Rejected"];
    return labels[stageIndex] || `Stage ${stageIndex + 1}`;
  };

  const getStatusBadge = (status) => {
    const styles = {
      completed: "bg-green-100 text-green-700",
      pending: "bg-amber-100 text-amber-700",
      locked: "bg-gray-100 text-gray-500",
      rejected: "bg-red-100 text-red-700",
    };
    const labels = {
      completed: "✅ Completed",
      pending: "📋 Pending",
      locked: "🔒 Locked",
      rejected: "❌ Rejected",
    };
    return (
      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${styles[status] || styles.locked}`}>
        {labels[status] || status}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-red-600 border-t-transparent mx-auto mb-4"></div>
          <p className="text-gray-600">Loading application details...</p>
        </div>
      </div>
    );
  }

  if (!isAdmin) return null;

  if (!application) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="text-center bg-white p-8 rounded-xl shadow-lg">
          <p className="text-gray-600 text-lg">Application not found</p>
          <Link href="/ctrlpanel/oprec-applications" className="text-red-600 hover:text-red-800 mt-4 inline-block">
            ← Back to Applications
          </Link>
        </div>
      </div>
    );
  }

  const isRejected = Object.values(application.stageStatus || {}).includes("rejected");
  const currentStage = application.currentStage;
  const isAccepted = application.stageStatus?.[3] === "completed";
  const savedDivision = application.acceptedAs || "";
  const divisionChanged = selectedDivision && selectedDivision !== savedDivision;

  let rejectedStageIndex = -1;
  if (isRejected) {
    for (let i = 0; i < 4; i++) {
      if (application.stageStatus?.[i] === "rejected") {
        rejectedStageIndex = i;
        break;
      }
    }
  }

  const interview = application.interview || null;
  const venueLabel =
    VENUES.find((v) => v.id === interview?.venueId)?.label ||
    interview?.venueLabel ||
    "—";

  return (
    <div className="min-h-screen bg-gray-100 py-12 px-4 md:px-8">
      <div className="max-w-4xl mx-auto">
        {/* Back Button */}
        <Link
          href="/ctrlpanel/oprec-applications"
          className="inline-flex items-center gap-2 text-red-600 hover:text-red-800 mb-6"
        >
          ← Back to Applications
        </Link>

        {/* Header */}
        <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
          <div className={`px-6 py-4 border-b ${isRejected ? "bg-red-50" : "bg-gradient-to-r from-red-50 to-amber-50"}`}>
            <div className="flex justify-between items-start">
              <div>
                <h1 className="text-2xl font-bold font-montserrat text-gray-800">
                  Application Details
                </h1>
                <p className="text-sm text-gray-500 mt-1">
                  Submitted on {new Date(application.submittedAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              {isRejected && rejectedStageIndex !== -1 && (
                <span className="px-4 py-2 bg-red-100 text-red-700 rounded-full text-sm font-semibold">
                  ❌ Rejected at "{getStageLabel(rejectedStageIndex)}"
                </span>
              )}
              {!isRejected && isAccepted && savedDivision && (
                <span className="px-4 py-2 bg-green-100 text-green-700 rounded-full text-sm font-semibold">
                  ✅ Accepted as {savedDivision}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Personal Information */}
        {showPersonalInfo && (
          <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
            <div className="px-6 py-4 bg-gray-50 border-b">
              <h2 className="text-lg font-semibold font-montserrat text-gray-800">
                👤 Personal Information
              </h2>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500 font-medium">Full Name</p>
                <p className="text-gray-900 font-medium">{application.name}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 font-medium">Email</p>
                <p className="text-gray-900">{application.email}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 font-medium">Phone (WA)</p>
                <p className="text-gray-900">{application.phone}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 font-medium">Birth Date</p>
                <p className="text-gray-900">
                  {new Date(application.birthDate).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Education */}
        {showEducation && (
          <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
            <div className="px-6 py-4 bg-gray-50 border-b">
              <h2 className="text-lg font-semibold font-montserrat text-gray-800">
                🎓 Education
              </h2>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500 font-medium">University</p>
                <p className="text-gray-900">{application.university}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 font-medium">Student ID</p>
                <p className="text-gray-900">{application.studentId}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 font-medium">Graduation Year</p>
                <p className="text-gray-900">{application.graduationYear}</p>
              </div>
            </div>
          </div>
        )}

        {/* Application Details */}
        {showApplicationDetails && (
          <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
            <div className="px-6 py-4 bg-gray-50 border-b">
              <h2 className="text-lg font-semibold font-montserrat text-gray-800">
                📋 Application Details
              </h2>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <p className="text-sm text-gray-500 font-medium">Motivation</p>
                <div className="mt-1 p-4 bg-gray-50 text-gray-700 rounded-lg whitespace-pre-wrap">
                  {application.motivation}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500 font-medium">1st Choice</p>
                  <p className="text-gray-900 font-medium">{application.firstChoice}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 font-medium">2nd Choice</p>
                  <p className="text-gray-900 font-medium">{application.secondChoice}</p>
                </div>
              </div>
              <div>
                <p className="text-sm text-gray-500 font-medium">Available for Other Positions</p>
                <p className="text-gray-900">{application.otherPosition ? "✅ Ya" : "❌ Tidak"}</p>
              </div>
            </div>
          </div>
        )}

        {/* Documents */}
        {showDocuments && (
          <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
            <div className="px-6 py-4 bg-gray-50 border-b">
              <h2 className="text-lg font-semibold font-montserrat text-gray-800">
                📄 Documents
              </h2>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500 font-medium">Surat Pernyataan</p>
                {application.statementUrl ? (
                  <a
                    {...privateMediaLink(application.statementUrl)}
                    onClick={downloadPrivateMediaOnClick}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-red-600 hover:text-red-800 font-medium mt-1"
                  >
                    <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                      <path d="M10 11a1 1 0 011 1v3a1 1 0 11-2 0v-3a1 1 0 011-1z" />
                      <path d="M9 7a1 1 0 011 1v1a1 1 0 11-2 0V8a1 1 0 011-1z" />
                    </svg>
                    View PDF
                  </a>
                ) : (
                  <p className="text-gray-400 mt-1">Not uploaded</p>
                )}
              </div>
              <div>
                <p className="text-sm text-gray-500 font-medium">CV</p>
                {application.cvUrl ? (
                  <a
                    {...privateMediaLink(application.cvUrl)}
                    onClick={downloadPrivateMediaOnClick}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-red-600 hover:text-red-800 font-medium mt-1"
                  >
                    <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                      <path d="M10 11a1 1 0 011 1v3a1 1 0 11-2 0v-3a1 1 0 011-1z" />
                      <path d="M9 7a1 1 0 011 1v1a1 1 0 11-2 0V8a1 1 0 011-1z" />
                    </svg>
                    View PDF
                  </a>
                ) : (
                  <p className="text-gray-400 mt-1">Not uploaded</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Test Answers */}
        {showTestAnswers && (
          <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
            <div className="px-6 py-4 bg-gray-50 border-b">
              <h2 className="text-lg font-semibold font-montserrat text-gray-800">
                📝 Test Answers
              </h2>
            </div>
            <div className="p-6 grid grid-cols-1 gap-4">
              <div>
                <p className="text-sm text-gray-500 font-medium">Test Submission</p>
                {application.testUrl ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center gap-3">
                      <a
                        {...privateMediaLink(application.testUrl)}
                        onClick={downloadPrivateMediaOnClick}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-800 font-medium"
                      >
                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                          <path d="M10 11a1 1 0 011 1v3a1 1 0 11-2 0v-3a1 1 0 011-1z" />
                          <path d="M9 7a1 1 0 011 1v1a1 1 0 11-2 0V8a1 1 0 011-1z" />
                        </svg>
                        View Test Answers
                      </a>
                      {application.testSubmittedAt && (() => {
                        const deadline = new Date("2026-09-16T23:59:00+08:00");
                        const submittedDate = new Date(application.testSubmittedAt);
                        const isLate = submittedDate > deadline;
                        return isLate ? (
                          <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-semibold">
                            ⚠️ LATE
                          </span>
                        ) : null;
                      })()}
                    </div>
                    {application.testSubmittedAt && (
                      <p className="text-xs text-gray-400">
                        Submitted on: {new Date(application.testSubmittedAt).toLocaleString("id-ID", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {(() => {
                          const deadline = new Date("2026-09-16T23:59:00+08:00");
                          const submittedDate = new Date(application.testSubmittedAt);
                          const isLate = submittedDate > deadline;
                          return isLate ? (
                            <span className="text-red-600 ml-2 font-medium">(Late Submission)</span>
                          ) : (
                            <span className="text-green-600 ml-2 font-medium">(On Time)</span>
                          );
                        })()}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-gray-400 mt-1">Not submitted yet</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Interview Schedule */}
        {currentStage >= 1 && currentStage !== 4 && (
          <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
            <div className="px-6 py-4 bg-gray-50 border-b flex justify-between items-center">
              <h2 className="text-lg font-semibold font-montserrat text-gray-800">
                🗓️ Interview Schedule
              </h2>
              {!editingInterview && (
                <button
                  onClick={() => {
                    setEditDate(interview?.dayId || "");
                    setEditHour(interview?.hourLabel || "");
                    setEditLocation(interview?.location || "");
                    setEditingInterview(true);
                  }}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-purple-100 text-purple-700 hover:bg-purple-200 transition-colors"
                >
                  ✏️ Edit
                </button>
              )}
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                <p className="text-xs text-gray-600">Applicant's University:</p>
                <p className="text-sm font-semibold text-gray-800">
                  {application.university || "Not provided"}
                </p>
              </div>

              {interview && (interview.slotId || interview.scheduledAt) ? (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-gray-600 font-medium">Current Booking</p>
                    {interview.status && (
                      <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
                        {interview.status}
                      </span>
                    )}
                  </div>

                  <div>
                    <p className="text-xs text-gray-500">Date &amp; Time</p>
                    <p className="text-sm font-semibold text-gray-800">
                      {interview.scheduledAt?.toDate
                        ? interview.scheduledAt.toDate().toLocaleString("id-ID", {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                        : interview.dayId
                          ? `${interview.dayId} · ${interview.hourLabel || ""}`
                          : "—"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-500">Location</p>
                    <p className="text-sm text-gray-800">
                      {interview.location || venueLabel}
                    </p>
                  </div>

                  {interview.slotId && (
                    <div>
                      <p className="text-xs text-gray-500">Slot ID</p>
                      <p className="text-xs font-mono text-gray-600">{interview.slotId}</p>
                    </div>
                  )}

                  {interview.manuallyEdited && (
                    <p className="text-xs text-amber-700 italic">
                      ⚠️ Manually edited by admin
                      {interview.manuallyEditedAt?.toDate
                        ? ` on ${interview.manuallyEditedAt.toDate().toLocaleString("id-ID")}`
                        : ""}
                    </p>
                  )}
                </div>
              ) : (
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-center">
                  <p className="text-sm text-gray-500 italic">No interview booked yet</p>
                </div>
              )}

              {editingInterview && (
                <div className="border-t border-gray-200 pt-4 space-y-4">
                  <p className="text-sm font-semibold text-gray-700">Manual Override</p>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Date <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-4 py-2 text-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Time <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="time"
                      value={editHour}
                      onChange={(e) => setEditHour(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-4 py-2 text-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                    <p className="text-xs text-gray-400 mt-1">
                      Slot end time is auto-computed as +1 hour.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Location (optional)
                    </label>
                    <input
                      type="text"
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                      placeholder="e.g., CUHK-SZ Conference Complex I Room 701"
                      className="w-full rounded-lg border border-gray-300 px-4 py-2 text-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>

                  <div className="flex gap-3">
                    <button
                      onClick={saveInterviewOverride}
                      disabled={savingInterview}
                      className="flex-1 bg-gradient-to-r from-purple-600 to-purple-500 text-white font-bold py-3 px-6 rounded-lg hover:shadow-lg hover:scale-[1.02] transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {savingInterview ? (
                        <span className="flex items-center justify-center gap-2">
                          <span className="animate-spin h-5 w-5 border-2 border-white border-t-transparent rounded-full"></span>
                          Saving...
                        </span>
                      ) : (
                        "Save Changes"
                      )}
                    </button>

                    <button
                      onClick={() => setEditingInterview(false)}
                      disabled={savingInterview}
                      className="px-6 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>

                  {interview && (interview.slotId || interview.scheduledAt) && (
                    <button
                      onClick={clearInterview}
                      disabled={savingInterview}
                      className="w-full text-sm text-red-600 hover:text-red-800 underline disabled:opacity-50"
                    >
                      🗑️ Clear interview schedule entirely
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Acceptance Box — only shows after Accept clicked */}
        {showAcceptBox && !isRejected && (
          <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6 border-2 border-green-200">
            <div className="px-6 py-4 bg-green-50 border-b flex justify-between items-center">
              <h2 className="text-lg font-semibold font-montserrat text-green-800">
                ✅ {isAccepted ? "Change Accepted Division" : "Accept Applicant"}
              </h2>
              <button
                onClick={cancelAccept}
                disabled={savingAccept}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-gray-200 text-gray-700 hover:bg-gray-300 transition-colors disabled:opacity-50"
              >
                ✕ Close
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Accepted Division <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedDivision}
                  onChange={(e) => {
                    setSelectedDivision(e.target.value);
                    setConfirmingAccept(false);
                  }}
                  disabled={savingAccept}
                  className="w-full rounded-lg border border-gray-300 px-4 py-2 text-gray-700 focus:outline-none focus:ring-2 focus:ring-green-500 disabled:bg-gray-100"
                >
                  <option value="">— Pick a division —</option>
                  {DIVISIONS.map((d) => (
                    <option key={d.code} value={d.name}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
                {savedDivision && (
                  <p className="text-xs text-gray-500 mt-1">
                    Currently accepted as <span className="font-semibold">{savedDivision}</span>.
                  </p>
                )}
              </div>

              {/* Division hint — original choices */}
              <div className="text-xs text-gray-500 flex flex-wrap gap-3">
                <span>
                  1st choice: <span className="font-medium text-gray-700">{application.firstChoice || "—"}</span>
                </span>
                <span>
                  2nd choice: <span className="font-medium text-gray-700">{application.secondChoice || "—"}</span>
                </span>
              </div>

              {/* Step 2: confirmation warning */}
              {confirmingAccept && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg p-4">
                  <p className="text-sm font-semibold text-amber-800 mb-1">
                    ⚠️ Confirm action
                  </p>
                  <p className="text-sm text-amber-800">
                    {isAccepted
                      ? <>Switch <span className="font-semibold">{application.name}</span>'s accepted division from <span className="font-semibold">{savedDivision}</span> to <span className="font-semibold">{selectedDivision}</span>?</>
                      : <>Accept <span className="font-semibold">{application.name}</span> into <span className="font-semibold">{selectedDivision}</span>? This will mark the "Accepted" stage as completed.</>}
                  </p>
                  <div className="flex gap-3 mt-3">
                    <button
                      onClick={commitAccept}
                      disabled={savingAccept}
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {savingAccept ? "Saving..." : "Yes, confirm"}
                    </button>
                    <button
                      onClick={() => setConfirmingAccept(false)}
                      disabled={savingAccept}
                      className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Primary action button */}
              {!confirmingAccept && (
                <button
                  onClick={requestConfirmAccept}
                  disabled={savingAccept || !selectedDivision || (isAccepted && !divisionChanged)}
                  className="w-full bg-gradient-to-r from-green-600 to-emerald-500 text-white font-bold py-3 px-6 rounded-lg hover:shadow-lg hover:scale-[1.02] transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isAccepted
                    ? divisionChanged
                      ? `Switch to "${selectedDivision}"`
                      : "Pick a different division to switch"
                    : "Confirm Acceptance"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Progress Status & Actions */}
        <div className="bg-white rounded-xl shadow-lg overflow-hidden mb-6">
          <div className="px-6 py-4 bg-gray-50 border-b">
            <h2 className="text-lg font-semibold font-montserrat text-gray-800">
              📊 Application Progress
            </h2>
          </div>
          <div className="p-6">
            <div className="grid grid-cols-5 gap-2 mb-6">
              {[0, 1, 2, 3, 4].map((stage) => {
                let status;
                if (stage === 4) {
                  status = isRejected ? "rejected" : "locked";
                } else {
                  status = application.stageStatus?.[stage] || "locked";
                }
                return (
                  <div key={stage} className="text-center">
                    <div className={`p-3 rounded-lg ${status === "completed" ? "bg-green-50 border border-green-200" :
                      status === "pending" ? "bg-amber-50 border border-amber-200" :
                        status === "rejected" ? "bg-red-50 border border-red-200" :
                          "bg-gray-50 border border-gray-200"
                      }`}>
                      <div className="text-2xl mb-1">
                        {status === "completed" ? "✅" :
                          status === "pending" ? "⏳" :
                            status === "rejected" ? "❌" : "🔒"}
                      </div>
                      <p className="text-xs font-medium text-gray-600">
                        {getStageLabel(stage)}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        {getStatusBadge(status)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-3 mt-4 pt-4 border-t border-gray-200">
              {!isRejected && (
                <>
                  <button
                    onClick={() => handleStageComplete(0)}
                    disabled={updating || application.stageStatus?.[0] === "completed"}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-md text-sm font-medium transition-colors"
                  >
                    Complete Form
                  </button>
                  <button
                    onClick={() => handleStageComplete(1)}
                    disabled={updating || application.stageStatus?.[1] === "completed" || application.stageStatus?.[0] !== "completed"}
                    className="px-4 py-2 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-md text-sm font-medium transition-colors"
                  >
                    Complete Written Test
                  </button>
                  <button
                    onClick={() => handleStageComplete(2)}
                    disabled={updating || application.stageStatus?.[2] === "completed" || application.stageStatus?.[1] !== "completed"}
                    className="px-4 py-2 bg-purple-500 hover:bg-purple-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-md text-sm font-medium transition-colors"
                  >
                    Complete Interview
                  </button>

                  {/* Accept button — behavior depends on isAccepted */}
                  <button
                    onClick={() => {
                      if (isAccepted) {
                        // Already accepted → open box directly to change division
                        beginAccept();
                      } else {
                        if (application.stageStatus?.[2] !== "completed") return;
                        beginAccept();
                      }
                    }}
                    disabled={
                      updating ||
                      (isAccepted
                        ? false // always clickable when accepted (edit mode)
                        : application.stageStatus?.[2] !== "completed")
                    }
                    className={`px-4 py-2 rounded-md text-sm font-medium transition-colors text-white disabled:bg-gray-300 disabled:cursor-not-allowed ${isAccepted
                        ? "bg-emerald-500 hover:bg-emerald-600"
                        : "bg-green-500 hover:bg-green-600"
                      }`}
                  >
                    {isAccepted ? "Edit Acceptance ✏️" : "Accept ✅"}
                  </button>

                  <button
                    onClick={handleReject}
                    disabled={updating}
                    className="px-4 py-2 bg-red-500 hover:bg-red-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-md text-sm font-medium transition-colors"
                  >
                    Reject ❌
                  </button>
                </>
              )}
              {isRejected && (
                <button
                  onClick={handleUnreject}
                  disabled={updating}
                  className="px-4 py-2 bg-gray-600 hover:bg-gray-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white rounded-md text-sm font-medium transition-colors"
                >
                  Unreject 🔄
                </button>
              )}
            </div>
            {updating && (
              <div className="mt-3 text-sm text-gray-500">
                Updating... Please wait.
              </div>
            )}
            {isRejected && rejectedStageIndex !== -1 && (
              <div className="mt-3 text-sm text-red-600">
                ⚠️ This applicant was rejected at the "{getStageLabel(rejectedStageIndex)}" stage.
                Click "Unreject" to restore their progress.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
