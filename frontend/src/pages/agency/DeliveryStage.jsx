import { useState, useEffect, useRef } from "react";
import { Upload, Loader, Trash2, Film, Download, MessageSquare, Check, X, Play, Clock, Send, Package, UserCheck, History } from "lucide-react";
import ResetStageButton from "./ResetStageButton";

export default function DeliveryStage({ projectId, project, onUpdate, user, isClient }) {
  const [files, setFiles] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [reviewText, setReviewText] = useState("");
  const [timestamp, setTimestamp] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [activeVideo, setActiveVideo] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [selectedVendor, setSelectedVendor] = useState(project?.delivery_final_vendor || "");
  const [savingVendor, setSavingVendor] = useState(false);
  const [vendorSavedAt, setVendorSavedAt] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const fileRef = useRef(null);
  const videoRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;
  const isApproved = project?.stages?.delivery?.approved === true;

  useEffect(() => { fetchFiles(); fetchReviews(); fetchAssignments(); }, [projectId]);

  // Keep the final-vendor selector in sync if the project doc changes (e.g. after onUpdate)
  useEffect(() => {
    setSelectedVendor(project?.delivery_final_vendor || "");
  }, [project?.delivery_final_vendor]);

  const saveFinalVendor = async (vendor_email) => {
    setSavingVendor(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/delivery/final-vendor`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ vendor_email }),
      });
      setVendorSavedAt(Date.now());
      onUpdate && onUpdate();
    } catch (e) { console.error(e); }
    finally { setSavingVendor(false); }
  };

  const exportPackage = async () => {
    setExporting(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/delivery/export`, { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const manifest = await res.json();
      const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (manifest?.project?.name || "project").replace(/[^a-z0-9-_]+/gi, "_").slice(0, 60);
      a.download = `${safeName}_delivery_manifest.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      alert("Export failed — please retry.");
    } finally { setExporting(false); }
  };

  const approveDelivery = async () => {
    if (!window.confirm("Approve final delivery? This marks the project as shipped.")) return;
    setApproving(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/stages/delivery/approve`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ approved: true }),
      });
      if (!res.ok) throw new Error("Approve failed");
      onUpdate && onUpdate();
    } catch (e) {
      console.error(e);
      alert("Approval failed — please retry.");
    } finally { setApproving(false); }
  };

  const fetchAssignments = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/assignments`, { credentials: "include" });
      const data = await res.json();
      setAssignments(Array.isArray(data) ? data : []);
    } catch (e) { console.error(e); }
  };

  const fetchFiles = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/delivery/files`, { credentials: "include" });
    const data = await res.json();
    setFiles(data);
    if (data.length > 0 && !activeVideo) setActiveVideo(data[0].delivery_file_id);
  };

  const fetchReviews = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/delivery`, { credentials: "include" });
    const data = await res.json();
    setReviews(data.reviews || []);
  };

  const uploadVideo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("notes", "");
      await fetch(`${API}/api/agency/projects/${projectId}/delivery/upload`, {
        method: "POST", credentials: "include", body: formData
      });
      fetchFiles();
    } catch (err) { console.error(err); }
    finally { setUploading(false); e.target.value = ""; }
  };

  const deleteFile = async (fileId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/delivery/files/${fileId}`, {
      method: "DELETE", credentials: "include"
    });
    if (activeVideo === fileId) setActiveVideo(null);
    fetchFiles();
  };

  const saveFeedback = async (fileId, feedback) => {
    await fetch(`${API}/api/agency/projects/${projectId}/delivery/files/${fileId}/feedback`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "include",
      body: JSON.stringify({ feedback })
    });
    fetchFiles();
  };

  const addReview = async () => {
    if (!reviewText.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/delivery/review`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({ text: reviewText, timestamp, type: "comment" })
      });
      setReviewText("");
      fetchReviews();
    } catch (err) { console.error(err); }
    finally { setSubmitting(false); }
  };

  const deleteReview = async (reviewId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/delivery/reviews/${reviewId}`, {
      method: "DELETE", credentials: "include"
    });
    fetchReviews();
  };

  const captureTimestamp = () => {
    if (videoRef.current) setTimestamp(Math.round(videoRef.current.currentTime * 10) / 10);
  };

  const seekTo = (ts) => {
    if (videoRef.current) { videoRef.current.currentTime = ts; videoRef.current.play(); }
  };

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const activeFile = files.find(f => f.delivery_file_id === activeVideo);

  return (
    <div className="space-y-4" data-testid="delivery-stage">
      {/* Upload + File List */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h3 className="font-bold">Final Delivery</h3>
            <p className="text-xs text-[#141414b2]">Upload final videos for client review and approval</p>
          </div>
          <div className="flex items-center gap-2">
            <ResetStageButton projectId={projectId} stage="delivery" onReset={() => { setFiles([]); setReviews([]); setActiveVideo(null); onUpdate(); }} />
            <input type="file" ref={fileRef} className="hidden" accept="video/*" onChange={uploadVideo} />
            <button onClick={() => fileRef.current?.click()} disabled={uploading}
              className="btn-primary text-sm px-4 py-2 flex items-center gap-2" data-testid="upload-delivery-btn">
              {uploading ? <Loader className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Upload Video
            </button>
          </div>
        </div>

        {/* File tabs */}
        {files.length > 1 && (
          <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
            {files.map((f, i) => (
              <div key={f.delivery_file_id} className="flex items-center gap-0.5 group/tab">
                <button onClick={() => setActiveVideo(f.delivery_file_id)}
                  className={`text-xs px-3 py-1 rounded-full whitespace-nowrap flex items-center gap-1 ${activeVideo === f.delivery_file_id ? "bg-[#06B6D4] text-black font-medium" : "bg-black/[0.04] text-[#141414b2] hover:bg-black/[0.06]"}`}
                  data-testid={`delivery-tab-${i}`}>
                  <Film className="w-3 h-3" /> {f.original_name.length > 25 ? f.original_name.slice(0, 25) + "..." : f.original_name}
                </button>
                {user?.user_id === f.uploaded_by && (
                  <button onClick={() => deleteFile(f.delivery_file_id)} className="opacity-0 group-hover/tab:opacity-100 text-[#141414b2] hover:text-[#E63946]">
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Select Final Vendor + Export + History */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Select Final Vendor */}
        <div className="card p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#141414]/50 mb-2 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" /> Final Vendor
            {savingVendor && <Loader className="w-3 h-3 animate-spin ml-1" />}
            {!savingVendor && vendorSavedAt && (
              <span className="text-[10px] text-emerald-600 ml-1 font-medium normal-case tracking-normal">Saved</span>
            )}
          </h4>
          {assignments.filter(a => a.stage === "delivery" || a.stage === "production").length > 0 ? (
            <select
              value={selectedVendor}
              onChange={(e) => { setSelectedVendor(e.target.value); saveFinalVendor(e.target.value); }}
              className="input-field text-sm w-full" data-testid="select-final-vendor"
            >
              <option value="">Select vendor...</option>
              {[...new Set(assignments.map(a => a.vendor_email))].map(v => (
                <option key={v} value={v}>{v.split("@")[0]}</option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-[#141414]/40">No vendors assigned</p>
          )}
          {selectedVendor && (
            <p className="text-[10px] text-[#141414]/50 mt-1.5">Shipping <span className="font-medium text-[#141414]">{selectedVendor}</span>'s cut</p>
          )}
        </div>

        {/* Export Package */}
        <div className="card p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#141414]/50 mb-2 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5" /> Export Package
          </h4>
          <p className="text-[10px] text-[#141414]/40 mb-2">Manifest with every asset URL (video, script, storyboard, refs)</p>
          <button
            onClick={exportPackage}
            disabled={exporting}
            className="btn-secondary w-full text-xs py-2 flex items-center justify-center gap-1.5 disabled:opacity-40"
            data-testid="export-package-btn"
          >
            {exporting ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {exporting ? "Preparing..." : "Download manifest"}
          </button>
        </div>

        {/* Version History */}
        <div className="card p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#141414]/50 mb-2 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" /> Version History
            <span className="text-[10px] text-[#141414]/40 ml-1 font-medium normal-case tracking-normal">({files.length})</span>
          </h4>
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="btn-secondary w-full text-xs py-2 flex items-center justify-center gap-1.5"
            data-testid="toggle-history-btn"
          >
            <Clock className="w-3.5 h-3.5" /> {showHistory ? "Hide" : "Show"} Archive
          </button>
          {showHistory && (
            <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto">
              {files.length === 0 && <p className="text-[10px] text-[#141414]/40">No files yet</p>}
              {files.map((f, i) => (
                <button key={f.delivery_file_id} onClick={() => setActiveVideo(f.delivery_file_id)}
                  className={`w-full flex items-center justify-between py-1 text-[10px] hover:bg-black/[0.04] rounded px-1.5 transition-colors ${activeVideo === f.delivery_file_id ? "bg-black/[0.04]" : ""}`}>
                  <span className="text-[#141414]/80 truncate flex items-center gap-1.5">
                    <Film className="w-2.5 h-2.5 flex-shrink-0" />
                    v{files.length - i} · {f.original_name}
                  </span>
                  <span className="text-[#141414]/40 flex-shrink-0 ml-2">
                    {f.created_at ? new Date(f.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Approve / status row */}
      {files.length > 0 && (
        <div className={`card p-4 flex items-center justify-between ${isApproved ? "bg-emerald-50/40 border-emerald-200/60" : ""}`} data-testid="delivery-approve-row">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-full flex items-center justify-center ${isApproved ? "bg-emerald-500/15 text-emerald-700" : "bg-[#f2f1ee] text-[#141414]/40"}`}>
              <Check className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold">
                {isApproved ? "Delivery approved" : "Awaiting final approval"}
              </p>
              <p className="text-xs text-[#141414]/55">
                {isApproved
                  ? `Locked on ${project?.stages?.delivery?.approved_at ? new Date(project.stages.delivery.approved_at).toLocaleString() : "—"}`
                  : "Once approved, the project is marked shipped."}
              </p>
            </div>
          </div>
          {!isApproved && !isClient && (
            <button onClick={approveDelivery} disabled={approving}
              className="btn-primary text-sm px-4 py-2 flex items-center gap-2 disabled:opacity-50"
              data-testid="approve-delivery-btn">
              {approving ? <Loader className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Approve delivery
            </button>
          )}
        </div>
      )}

      {/* Client mode: hide upload button */}
      {isClient && (
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3B82F6]/5 border border-[#3B82F6]/10">
          <span className="text-xs text-[#3B82F6]/60">Review mode — you can approve or request changes but cannot upload files</span>
        </div>
      )}

      {/* Video Player + Feedback */}
      {!activeFile ? (
        <div className="card p-12 text-center">
          <Film className="w-12 h-12 text-[#141414b2] mx-auto mb-3" />
          <p className="text-[#141414b2] mb-1">No final video uploaded yet</p>
          <p className="text-xs text-[#555]">Upload the final cut for client review</p>
        </div>
      ) : (
        <DeliveryFileCard file={activeFile} videoRef={videoRef} onDelete={deleteFile} onSaveFeedback={saveFeedback} apiBase={API} user={user} />
      )}

      {/* Timestamp Reviews */}
      {activeFile && (
        <div className="card p-5">
          <h4 className="text-sm font-medium mb-3 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#06B6D4]" /> Timestamp Reviews
          </h4>

          <div className="flex gap-2 mb-4">
            <button onClick={captureTimestamp}
              className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1 flex-shrink-0" data-testid="capture-timestamp-btn">
              <Clock className="w-3 h-3" /> {formatTime(timestamp)}
            </button>
            <input type="text" value={reviewText} onChange={e => setReviewText(e.target.value)}
              className="input-field flex-1 text-sm" placeholder="Add review at this timestamp..."
              onKeyDown={e => e.key === "Enter" && addReview()} data-testid="review-input" />
            <button onClick={addReview} disabled={submitting || !reviewText.trim()} className="btn-primary px-3" data-testid="send-review-btn">
              <Send className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {reviews.length === 0 ? (
              <p className="text-xs text-[#555] text-center py-4">No reviews yet. Play the video and add timestamp comments.</p>
            ) : reviews.map(r => (
              <div key={r.review_id} className="flex gap-2 bg-white rounded-lg p-2.5 border border-black/[0.06] group/review" data-testid={`review-${r.review_id}`}>
                <button onClick={() => seekTo(r.timestamp)}
                  className="text-xs bg-[#06B6D4]/15 text-[#06B6D4] px-2 py-0.5 rounded font-mono flex-shrink-0 hover:bg-[#06B6D4]/25 transition-colors flex items-center gap-1">
                  <Play className="w-2.5 h-2.5" /> {formatTime(r.timestamp)}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {r.author_picture ? (
                      <img src={r.author_picture} alt="" className="w-4 h-4 rounded-full" />
                    ) : (
                      <div className="w-4 h-4 bg-[#06B6D4]/20 rounded-full flex items-center justify-center">
                        <span className="text-[8px] text-[#06B6D4] font-bold">{r.author_name?.[0]}</span>
                      </div>
                    )}
                    <span className="text-xs font-medium">{r.author_name}</span>
                    <span className="text-xs text-[#555]">{new Date(r.created_at).toLocaleDateString()}</span>
                    {user?.user_id === r.author_id && (
                      <button onClick={() => deleteReview(r.review_id)}
                        className="opacity-0 group-hover/review:opacity-100 text-[#141414b2] hover:text-[#E63946]" data-testid={`delete-review-${r.review_id}`}>
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-[#141414]/85 mt-0.5 whitespace-pre-wrap">{r.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Download */}
      {activeFile && (
        <div className="card p-5">
          <a href={`${API}${activeFile.file_url}`} download
            className="btn-primary w-full py-3 flex items-center justify-center gap-2 text-sm" data-testid="download-final-btn">
            <Download className="w-4 h-4" /> Download Final Video
          </a>
        </div>
      )}
    </div>
  );
}

function DeliveryFileCard({ file, videoRef, onDelete, onSaveFeedback, apiBase, user }) {
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackText, setFeedbackText] = useState(file.feedback || "");

  const handleSave = () => {
    onSaveFeedback(file.delivery_file_id, feedbackText);
    setShowFeedback(false);
  };

  return (
    <div className="card p-5">
      <div className="bg-black rounded-lg overflow-hidden mb-3">
        <video ref={videoRef} src={`${apiBase}${file.file_url}`} className="w-full max-h-[450px] object-contain" controls data-testid="delivery-video" />
      </div>

      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium">{file.original_name}</p>
          {file.notes && <p className="text-xs text-[#141414b2] mt-0.5">{file.notes}</p>}
          <p className="text-xs text-[#555] mt-0.5">{new Date(file.created_at).toLocaleDateString()}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setShowFeedback(!showFeedback)}
            className={`p-1.5 rounded-lg transition-colors ${showFeedback || file.feedback ? "bg-[#F59E0B]/15 text-[#F59E0B]" : "text-[#141414b2] hover:bg-black/[0.04] hover:text-[#141414]"}`}
            data-testid={`delivery-feedback-toggle-${file.delivery_file_id}`}>
            <MessageSquare className="w-4 h-4" />
          </button>
          {user?.user_id === file.uploaded_by && (
            <button onClick={() => onDelete(file.delivery_file_id)} className="p-1.5 rounded-lg text-[#141414b2] hover:bg-[#E63946]/10 hover:text-[#E63946]"
              data-testid={`delete-delivery-file-${file.delivery_file_id}`}>
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Existing feedback */}
      {file.feedback && !showFeedback && (
        <div className="bg-[#F59E0B]/5 rounded-lg p-2 mt-2 border border-[#F59E0B]/15" data-testid={`delivery-feedback-display-${file.delivery_file_id}`}>
          <p className="text-xs text-[#F59E0B] font-medium mb-0.5">Feedback</p>
          <p className="text-xs text-[#141414]/80 whitespace-pre-wrap">{file.feedback}</p>
        </div>
      )}

      {/* Feedback form */}
      {showFeedback && (
        <div className="bg-[#F59E0B]/5 rounded-lg p-2.5 mt-2 border border-[#F59E0B]/15 space-y-2" data-testid={`delivery-feedback-form-${file.delivery_file_id}`}>
          <textarea value={feedbackText} onChange={e => setFeedbackText(e.target.value)}
            className="input-field w-full h-16 resize-none text-xs" placeholder="Add feedback for this video..."
            data-testid={`delivery-feedback-text-${file.delivery_file_id}`} />
          <div className="flex gap-2">
            <button onClick={handleSave}
              className="flex-1 text-xs py-1.5 rounded bg-[#F59E0B] text-black font-medium hover:bg-[#F59E0B]/80 flex items-center justify-center gap-1"
              data-testid={`delivery-feedback-save-${file.delivery_file_id}`}>
              <Check className="w-3 h-3" /> Save
            </button>
            <button onClick={() => { setShowFeedback(false); setFeedbackText(file.feedback || ""); }}
              className="text-xs text-[#141414b2] px-3 flex items-center gap-1">
              <X className="w-3 h-3" /> Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
