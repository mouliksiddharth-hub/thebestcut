import { useState, useEffect, useRef } from "react";
import { Upload, Loader, Trash2, Film, Image, Music, Layers, MessageSquare, Check, X } from "lucide-react";
import ResetStageButton from "./ResetStageButton";

const FILE_TYPE_ICONS = { video: Film, image: Image, audio: Music, asset: Layers };
const FILE_TYPE_COLORS = { video: "#E63946", image: "#8B5CF6", audio: "#F59E0B", asset: "#10B981" };
const FILE_TYPE_LABELS = { video: "Videos", image: "Images", audio: "Audio", asset: "Assets" };

export default function ProductionStage({ projectId, project, onUpdate, user }) {
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [fileType, setFileType] = useState("video");
  const [notes, setNotes] = useState("");
  const fileRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchFiles(); }, [projectId]);

  const fetchFiles = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/production`, { credentials: "include" });
    setFiles(await res.json());
  };

  const uploadFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("file_type", fileType);
      formData.append("notes", notes);
      await fetch(`${API}/api/agency/projects/${projectId}/production/upload`, {
        method: "POST", credentials: "include", body: formData
      });
      setNotes("");
      fetchFiles();
    } catch (err) { console.error(err); }
    finally { setUploading(false); e.target.value = ""; }
  };

  const deleteFile = async (fileId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/production/${fileId}`, {
      method: "DELETE", credentials: "include"
    });
    fetchFiles();
  };

  const saveFeedback = async (fileId, feedback) => {
    await fetch(`${API}/api/agency/projects/${projectId}/production/${fileId}/feedback`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "include",
      body: JSON.stringify({ feedback })
    });
    fetchFiles();
  };

  const grouped = ["video", "image", "audio", "asset"].map(t => ({
    type: t, files: files.filter(f => f.file_type === t)
  })).filter(g => g.files.length > 0);

  return (
    <div className="space-y-4" data-testid="production-stage">
      <div className="card p-5">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h3 className="font-bold">Production Files</h3>
            <p className="text-xs text-[#141414b2]">Upload final assets for video production — end slates, voiceovers, music, logos, app screens, etc.</p>
          </div>
          <ResetStageButton projectId={projectId} stage="production" onReset={() => { setFiles([]); onUpdate(); }} />
        </div>

        <div className="flex items-end gap-3 mb-3 mt-3">
          <div className="flex-1">
            <label className="text-xs text-[#141414b2] mb-1 block">File Type</label>
            <div className="flex gap-1">
              {["video", "image", "audio", "asset"].map(t => {
                const Icon = FILE_TYPE_ICONS[t];
                return (
                  <button key={t} onClick={() => setFileType(t)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs capitalize transition-colors ${fileType === t ? "" : "text-[#141414b2] hover:bg-black/[0.04]"}`}
                    style={fileType === t ? { background: `${FILE_TYPE_COLORS[t]}20`, color: FILE_TYPE_COLORS[t] } : {}}
                    data-testid={`file-type-${t}`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {t}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <input type="file" ref={fileRef} className="hidden" onChange={uploadFile} />
            <button onClick={() => fileRef.current?.click()} disabled={uploading}
              className="btn-primary text-sm px-4 py-2 flex items-center gap-2" data-testid="upload-production-btn">
              {uploading ? <Loader className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Upload {fileType}
            </button>
          </div>
        </div>

        <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
          className="input-field w-full text-sm" placeholder="Add notes about this upload (optional)..." data-testid="production-notes-input" />
      </div>

      {files.length === 0 ? (
        <div className="card p-12 text-center">
          <Film className="w-12 h-12 text-[#141414b2] mx-auto mb-3" />
          <p className="text-[#141414b2] mb-1">No production files yet</p>
          <p className="text-xs text-[#555]">Upload videos, images, audio, or assets</p>
        </div>
      ) : (
        grouped.map(g => (
          <FileSection key={g.type} type={g.type} files={g.files} onDelete={deleteFile} onSaveFeedback={saveFeedback} apiBase={API} user={user} />
        ))
      )}
    </div>
  );
}

function FileSection({ type, files, onDelete, onSaveFeedback, apiBase, user }) {
  const Icon = FILE_TYPE_ICONS[type];
  const color = FILE_TYPE_COLORS[type];
  const title = FILE_TYPE_LABELS[type];
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-4 h-4" style={{ color }} />
        <h4 className="text-sm font-medium">{title}</h4>
        <span className="text-xs text-[#141414b2]">({files.length})</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {files.map(file => (
          <FileCard key={file.file_id} file={file} onDelete={onDelete} onSaveFeedback={onSaveFeedback} apiBase={apiBase} user={user} />
        ))}
      </div>
    </div>
  );
}

function FileCard({ file, onDelete, onSaveFeedback, apiBase, user }) {
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackText, setFeedbackText] = useState(file.feedback || "");
  const isVisual = ["image", "asset"].includes(file.file_type);

  const handleSave = () => {
    onSaveFeedback(file.file_id, feedbackText);
    setShowFeedback(false);
  };

  return (
    <div className="bg-white rounded-lg border border-black/[0.06] overflow-hidden" data-testid={`prod-file-${file.file_id}`}>
      {file.file_type === "video" && (
        <div className="aspect-video bg-black relative">
          <video src={`${apiBase}${file.file_url}`} className="w-full h-full object-contain" controls />
        </div>
      )}
      {isVisual && (
        <div className="aspect-video bg-black">
          <img src={`${apiBase}${file.file_url}`} alt="" className="w-full h-full object-contain" />
        </div>
      )}
      {file.file_type === "audio" && (
        <div className="p-3 bg-[#f2f1ee]">
          <audio src={`${apiBase}${file.file_url}`} controls className="w-full" style={{ height: 36 }} />
        </div>
      )}

      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate">{file.original_name}</p>
            {file.notes && <p className="text-xs text-[#141414b2] mt-0.5">{file.notes}</p>}
            <p className="text-xs text-[#555] mt-0.5">{new Date(file.created_at).toLocaleDateString()}</p>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
            <button onClick={() => setShowFeedback(!showFeedback)}
              className={`p-1.5 rounded-lg transition-colors ${showFeedback || file.feedback ? "bg-[#F59E0B]/15 text-[#F59E0B]" : "text-[#141414b2] hover:bg-black/[0.04] hover:text-[#141414]"}`}
              data-testid={`feedback-toggle-${file.file_id}`}>
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
            {user?.user_id === file.uploaded_by && (
              <button onClick={() => onDelete(file.file_id)} className="p-1.5 rounded-lg text-[#141414b2] hover:bg-[#E63946]/10 hover:text-[#E63946] transition-colors"
                data-testid={`delete-file-${file.file_id}`}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Existing feedback display */}
        {file.feedback && !showFeedback && (
          <div className="bg-[#F59E0B]/5 rounded-lg p-2 border border-[#F59E0B]/15" data-testid={`feedback-display-${file.file_id}`}>
            <p className="text-xs text-[#F59E0B] font-medium mb-0.5">Feedback</p>
            <p className="text-xs text-[#141414]/80 whitespace-pre-wrap">{file.feedback}</p>
          </div>
        )}

        {/* Feedback edit form */}
        {showFeedback && (
          <div className="bg-[#F59E0B]/5 rounded-lg p-2.5 border border-[#F59E0B]/15 space-y-2" data-testid={`feedback-form-${file.file_id}`}>
            <textarea value={feedbackText} onChange={e => setFeedbackText(e.target.value)}
              className="input-field w-full h-16 resize-none text-xs" placeholder="Add feedback for this file..."
              data-testid={`feedback-text-${file.file_id}`} />
            <div className="flex gap-2">
              <button onClick={handleSave}
                className="flex-1 text-xs py-1.5 rounded bg-[#F59E0B] text-black font-medium hover:bg-[#F59E0B]/80 flex items-center justify-center gap-1"
                data-testid={`feedback-save-${file.file_id}`}>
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
    </div>
  );
}
