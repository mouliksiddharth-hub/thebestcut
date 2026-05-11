import { useState, useEffect, useRef } from "react";
import {
  Upload, Loader, Edit3, ChevronDown, ChevronUp, Film, Clock, Lock, Trash2,
  Image, FileText, ExternalLink, Plus, Check, X, Undo2, MessageSquare, Layers
} from "lucide-react";
import ResetStageButton from "./ResetStageButton";

export default function StoryboardStage({ projectId, project, onUpdate, user }) {
  const [storyboards, setStoryboards] = useState([]);
  const [reference, setReference] = useState(null);
  const [assets, setAssets] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [activeVersion, setActiveVersion] = useState(null);
  const [expandedScene, setExpandedScene] = useState(null);
  const [editingScene, setEditingScene] = useState(null);
  const [assetLabel, setAssetLabel] = useState("");
  const [showAssetUpload, setShowAssetUpload] = useState(false);
  const fileRef = useRef(null);
  const refFileRef = useRef(null);
  const assetFileRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchStoryboards(); fetchReference(); fetchAssets(); }, [projectId]);

  const fetchStoryboards = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/storyboards`, { credentials: "include" });
    const data = await res.json();
    setStoryboards(data);
    if (data.length > 0 && !activeVersion) setActiveVersion(data[data.length - 1].storyboard_id);
  };
  const fetchReference = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/storyboard/references`, { credentials: "include" });
    const data = await res.json();
    setReference(data.length > 0 ? data[data.length - 1] : null);
  };
  const fetchAssets = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/storyboard/assets`, { credentials: "include" });
    setAssets(await res.json());
  };

  const uploadStoryboard = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("notes", "");
        await fetch(`${API}/api/agency/projects/${projectId}/storyboard/upload`, { method: "POST", credentials: "include", body: formData });
      }
      fetchStoryboards();
    } catch (err) { console.error(err); }
    finally { setUploading(false); e.target.value = ""; }
  };

  const uploadRef = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRef(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("scene_number", 1);
      formData.append("description", "");
      await fetch(`${API}/api/agency/projects/${projectId}/storyboard/upload-scene`, { method: "POST", credentials: "include", body: formData });
      fetchReference();
    } catch (err) { console.error(err); }
    finally { setUploadingRef(false); e.target.value = ""; }
  };

  const uploadAsset = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("label", assetLabel || file.name.replace(/\.[^.]+$/, ""));
      await fetch(`${API}/api/agency/projects/${projectId}/storyboard/assets`, { method: "POST", credentials: "include", body: formData });
      fetchAssets();
      setAssetLabel("");
      setShowAssetUpload(false);
    } catch (err) { console.error(err); }
    finally { setUploadingAsset(false); e.target.value = ""; }
  };

  const deleteAsset = async (assetId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/storyboard/assets/${assetId}`, { method: "DELETE", credentials: "include" });
    fetchAssets();
  };

  const deleteRef = async () => {
    if (!reference) return;
    await fetch(`${API}/api/agency/projects/${projectId}/storyboard/references/${reference.ref_id}`, { method: "DELETE", credentials: "include" });
    setReference(null);
  };

  const lockStoryboard = async (sbId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/storyboards/${sbId}/lock`, { method: "PUT", credentials: "include" });
    fetchStoryboards();
  };

  const deleteStoryboard = async (sbId) => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/storyboards/${sbId}`, { method: "DELETE", credentials: "include" });
    if (!res.ok) { const err = await res.json(); alert(err.detail || "Delete failed"); return; }
    if (activeVersion === sbId) setActiveVersion(null);
    fetchStoryboards();
  };

  const updateScene = async (sbId, sceneIdx, updates) => {
    await fetch(`${API}/api/agency/projects/${projectId}/storyboards/${sbId}/scenes/${sceneIdx}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(updates)
    });
    setEditingScene(null);
    fetchStoryboards();
  };

  const updateSceneAssets = async (sbId, sceneIdx, assetIds) => {
    await fetch(`${API}/api/agency/projects/${projectId}/storyboards/${sbId}/scenes/${sceneIdx}/assets`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ asset_ids: assetIds })
    });
    fetchStoryboards();
  };

  const updateSceneFeedback = async (sbId, sceneIdx, data) => {
    await fetch(`${API}/api/agency/projects/${projectId}/storyboards/${sbId}/scenes/${sceneIdx}/feedback`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(data)
    });
    fetchStoryboards();
  };

  const approveAllScenes = async (sbId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/storyboards/${sbId}/scenes/approve-all`, {
      method: "PUT", credentials: "include"
    });
    fetchStoryboards();
  };

  const openRefViewer = () => {
    if (!reference) return;
    const hasPages = reference.page_images?.length > 0;
    const isDoc = reference.file_type === "document" || reference.extracted_text;
    const w = window.open("", "_blank", "width=960,height=720,scrollbars=yes");
    if (!w) return;
    const title = reference.original_name || "Reference Storyboard";
    if (hasPages) {
      const imgs = reference.page_images.map((url, i) => `<div style="margin-bottom:24px;text-align:center"><div style="color:#8A8D9F;font-size:12px;margin-bottom:8px">Page ${i + 1} of ${reference.page_images.length}</div><img src="${API}${url}" style="max-width:100%;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,0.5)" /></div>`).join("");
      w.document.write(`<!DOCTYPE html><html><head><title>${title}</title><style>body{margin:0;padding:32px 48px;background:#0A0A14;font-family:-apple-system,sans-serif}h1{font-size:20px;color:#F59E0B;margin-bottom:24px;text-align:center}</style></head><body><h1>${title}</h1>${imgs}</body></html>`);
    } else if (isDoc) {
      const escaped = (reference.extracted_text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
      w.document.write(`<!DOCTYPE html><html><head><title>${title}</title><style>body{margin:0;padding:40px 60px;background:#0A0A14;color:#E0E0E0;font-family:-apple-system,sans-serif;line-height:1.7}h1{font-size:20px;color:#F59E0B;margin-bottom:24px}pre{white-space:pre-wrap;font-family:inherit;font-size:15px}</style></head><body><h1>${title}</h1><pre>${escaped}</pre></body></html>`);
    } else {
      w.document.write(`<!DOCTYPE html><html><head><title>${title}</title><style>body{margin:0;padding:20px;background:#0A0A14;display:flex;flex-direction:column;align-items:center}img{max-width:100%;border-radius:8px}h1{font-size:18px;color:#F59E0B;font-family:-apple-system,sans-serif;margin-bottom:12px}</style></head><body><h1>${title}</h1><img src="${API}${reference.image_url}" /></body></html>`);
    }
    w.document.close();
  };

  const activeSb = storyboards.find(s => s.storyboard_id === activeVersion);
  const isDoc = reference && (reference.file_type === "document" || reference.extracted_text);
  const isImage = reference && reference.image_url && !isDoc;

  const tagOptions = ["Framing off", "Wrong tone", "Missing element", "Lighting issue", "Color mismatch", "Needs more detail", "Perfect"];
  const statusColors = { pending: { bg: "#F59E0B20", text: "#F59E0B" }, changes_requested: { bg: "#E6394620", text: "#E63946" }, approved: { bg: "#10B98120", text: "#10B981" } };

  return (
    <div className="space-y-4" data-testid="storyboard-stage">
      {/* Reference Storyboard */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-bold text-sm">Reference Storyboard</h3>
            <p className="text-xs text-[#141414b2]">Upload a reference storyboard (PDF, PPTX, doc, or image)</p>
          </div>
          {!reference && (
            <div>
              <input type="file" ref={refFileRef} className="hidden" accept="image/*,.pdf,.doc,.docx,.txt,.md,.pptx,.ppt" onChange={uploadRef} />
              <button onClick={() => refFileRef.current?.click()} disabled={uploadingRef} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="upload-ref-btn">
                {uploadingRef ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />} Upload Reference
              </button>
            </div>
          )}
        </div>
        {reference ? (
          <div className="bg-white rounded-xl border border-black/[0.06] overflow-hidden">
            {isImage && <img src={`${API}${reference.image_url}`} alt="Reference" className="w-full max-h-[300px] object-contain bg-[#f2f1ee]" />}
            {isDoc && reference.page_images?.length > 0 ? (
              <div className="p-3 flex gap-2 overflow-x-auto">{reference.page_images.map((url, i) => (<img key={i} src={`${API}${url}`} alt={`Page ${i+1}`} className="h-40 rounded-lg border border-black/[0.06] flex-shrink-0 object-contain bg-[#f2f1ee]" />))}</div>
            ) : isDoc && reference.extracted_text ? (
              <div className="p-4 max-h-[200px] overflow-y-auto"><pre className="text-xs text-[#ccc] whitespace-pre-wrap font-sans leading-relaxed">{reference.extracted_text.slice(0, 500)}{reference.extracted_text.length > 500 ? "..." : ""}</pre></div>
            ) : null}
            <div className="flex items-center gap-3 px-3 py-2.5 border-t border-black/[0.06]">
              {isDoc ? <FileText className="w-4 h-4 text-[#F59E0B] flex-shrink-0" /> : <Image className="w-4 h-4 text-[#F59E0B] flex-shrink-0" />}
              <p className="text-xs font-medium flex-1 truncate">{reference.original_name}</p>
              <button onClick={openRefViewer} className="text-xs text-[#3B82F6] hover:text-[#60A5FA] flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#3B82F6]/10" data-testid="view-ref-btn"><ExternalLink className="w-3 h-3" /> View Full</button>
              {user?.user_id === reference.uploaded_by && (
                <button onClick={deleteRef} className="text-xs text-[#E63946] hover:text-[#FF6B6B] flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#E63946]/10" data-testid="delete-ref-btn"><Trash2 className="w-3 h-3" /> Replace</button>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center py-6 bg-white rounded-xl border border-dashed border-black/[0.06]">
            <FileText className="w-8 h-8 text-[#141414b2] mx-auto mb-2" />
            <p className="text-xs text-[#555]">No reference uploaded</p>
          </div>
        )}
      </div>

      {/* Asset Library */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2"><Layers className="w-4 h-4 text-[#8B5CF6]" /> Asset Library</h3>
            <p className="text-xs text-[#141414b2]">Upload logos, app screens, UI mockups — assign them per scene below</p>
          </div>
          <button onClick={() => setShowAssetUpload(!showAssetUpload)} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="add-asset-btn">
            <Plus className="w-3 h-3" /> Add Asset
          </button>
        </div>

        {showAssetUpload && (
          <div className="bg-white rounded-lg p-3 border border-[#8B5CF6]/20 mb-3 flex items-center gap-3" data-testid="asset-upload-form">
            <input value={assetLabel} onChange={e => setAssetLabel(e.target.value)} className="input-field flex-1 text-xs" placeholder="Asset label (e.g. App Logo, WhatsApp Screen)" data-testid="asset-label-input" />
            <input type="file" ref={assetFileRef} className="hidden" accept="image/*,.pdf,.svg" onChange={uploadAsset} />
            <button onClick={() => assetFileRef.current?.click()} disabled={uploadingAsset} className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="asset-upload-btn">
              {uploadingAsset ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />} Upload
            </button>
            <button onClick={() => setShowAssetUpload(false)} className="text-[#141414b2] hover:text-[#141414]"><X className="w-4 h-4" /></button>
          </div>
        )}

        {assets.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {assets.map(a => (
              <div key={a.asset_id} className="flex items-center gap-2 bg-white rounded-lg px-2.5 py-1.5 border border-black/[0.06] group" data-testid={`asset-${a.asset_id}`}>
                <img src={`${API}${a.file_url}`} alt={a.label} className="w-8 h-8 rounded object-cover bg-[#f2f1ee]" />
                <span className="text-xs font-medium max-w-[100px] truncate">{a.label}</span>
                {user?.user_id === a.uploaded_by && (
                  <button onClick={() => deleteAsset(a.asset_id)} className="text-[#141414b2] hover:text-[#E63946] opacity-0 group-hover:opacity-100" data-testid={`delete-asset-${a.asset_id}`}><Trash2 className="w-3 h-3" /></button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#555] text-center py-2">No assets yet. Upload logos, screens, or overlays to assign to scenes.</p>
        )}
      </div>

      {/* Storyboard Versions */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold">Storyboard Versions</h3>
          <div className="flex items-center gap-3">
            <ResetStageButton projectId={projectId} stage="storyboard" onReset={() => { setStoryboards([]); setReference(null); setAssets([]); onUpdate(); }} />
            <input type="file" ref={fileRef} className="hidden" accept="image/*,.pdf,.pptx,.ppt" multiple onChange={uploadStoryboard} />
            <button onClick={() => fileRef.current?.click()} disabled={uploading} className="btn-secondary text-sm px-3 py-1.5 flex items-center gap-1.5" data-testid="upload-storyboard-btn">
              {uploading ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Upload
            </button>
          </div>
        </div>

        {/* Version tabs — enhanced */}
        {storyboards.length > 0 && (
          <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
            {storyboards.map(sb => {
              const isSelected = activeVersion === sb.storyboard_id;
              const created = sb.created_at ? new Date(sb.created_at) : null;
              const timeStr = created ? `${created.toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "";
              const srcLabel = sb.source === "uploaded" ? "File" : sb.source === "ai_generated" ? "AI" : "Manual";
              return (
                <div key={sb.storyboard_id} className="flex items-center gap-0.5 group/tab">
                  <button onClick={() => setActiveVersion(sb.storyboard_id)}
                    className={`text-xs px-3 py-2 rounded-xl whitespace-nowrap flex flex-col items-start gap-0.5 border transition-colors ${
                      isSelected ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.06] hover:bg-[#f2f1ee]"
                    }`}
                    data-testid={`version-tab-${sb.storyboard_id}`}
                  >
                    <div className="flex items-center gap-1.5">
                      {sb.locked && <Lock className="w-3 h-3" />}
                      <span className="font-semibold">v{sb.version}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${isSelected ? "bg-white/20" : "bg-black/[0.05]"}`}>{srcLabel}</span>
                    </div>
                    <div className={`text-[9px] ${isSelected ? "text-white/50" : "text-[#141414]/40"}`}>
                      {srcLabel} · {timeStr}
                    </div>
                  </button>
                  {user?.user_id === sb.created_by && !sb.locked && (
                    <button onClick={() => deleteStoryboard(sb.storyboard_id)} className="opacity-0 group-hover/tab:opacity-100 text-[#141414b2] hover:text-[#E63946]"><Trash2 className="w-3 h-3" /></button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!activeSb ? (
          <div className="text-center py-12">
            <Film className="w-12 h-12 text-[#141414b2] mx-auto mb-3" />
            <p className="text-[#141414b2] mb-1">No storyboard yet</p>
            <p className="text-xs text-[#555]">Upload a storyboard</p>
          </div>
        ) : (
          <>
            <div className="flex gap-2 mb-3">
              {!activeSb.locked ? (
                <button onClick={() => lockStoryboard(activeSb.storyboard_id)} className="flex-1 text-xs py-2 rounded-lg bg-[#10B981] text-white font-medium hover:bg-[#10B981]/80 flex items-center justify-center gap-1" data-testid="lock-storyboard-btn"><Lock className="w-3 h-3" /> Lock as Final Storyboard</button>
              ) : (
                <div className="flex-1 text-xs py-2 rounded-lg bg-[#10B981]/15 text-[#10B981] font-medium text-center flex items-center justify-center gap-1"><Lock className="w-3 h-3" /> Locked as Final</div>
              )}
              {activeSb.scenes?.length > 0 && !activeSb.scenes.every(s => s.status === "approved") && (
                <button onClick={() => approveAllScenes(activeSb.storyboard_id)} className="text-xs py-2 px-3 rounded-lg bg-[#3B82F6]/15 text-[#3B82F6] hover:bg-[#3B82F6]/25 flex items-center gap-1" data-testid="approve-all-scenes-btn"><Check className="w-3 h-3" /> Approve All</button>
              )}
              {user?.user_id === activeSb.created_by && !activeSb.locked && (
                <button onClick={() => deleteStoryboard(activeSb.storyboard_id)} className="text-xs py-2 px-3 rounded-lg bg-[#E63946]/10 text-[#E63946] hover:bg-[#E63946]/20 flex items-center gap-1"><Trash2 className="w-3 h-3" /> Delete</button>
              )}
            </div>

            {/* Uploaded image storyboard */}
            {activeSb.source === "uploaded" && activeSb.file_url ? (
              <UploadedStoryboardView sb={activeSb} assets={assets} API={API} projectId={projectId} user={user} tagOptions={tagOptions} statusColors={statusColors} fetchStoryboards={fetchStoryboards} updateSceneAssets={updateSceneAssets} updateSceneFeedback={updateSceneFeedback} />
            ) : (
              /* AI/scene-based storyboard */
              <div className="space-y-2">
                {activeSb.title && (
                  <div className="flex items-center gap-3 mb-3">
                    <p className="text-sm font-medium">{activeSb.title}</p>
                    {activeSb.total_duration && <span className="text-xs text-[#141414b2] flex items-center gap-1"><Clock className="w-3 h-3" />{activeSb.total_duration}s</span>}
                  </div>
                )}
                {activeSb.scenes?.map((scene, idx) => (
                  <SceneCard
                    key={idx}
                    scene={scene}
                    idx={idx}
                    sb={activeSb}
                    assets={assets}
                    API={API}
                    projectId={projectId}
                    user={user}
                    tagOptions={tagOptions}
                    statusColors={statusColors}
                    expandedScene={expandedScene}
                    setExpandedScene={setExpandedScene}
                    editingScene={editingScene}
                    setEditingScene={setEditingScene}
                    updateScene={updateScene}
                    updateSceneAssets={updateSceneAssets}
                    updateSceneFeedback={updateSceneFeedback}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* Uploaded image storyboard — single image with feedback + assets */
function UploadedStoryboardView({ sb, assets, API, projectId, user, tagOptions, statusColors, fetchStoryboards, updateSceneAssets, updateSceneFeedback }) {
  const scene = sb.scenes?.[0] || {};
  const sceneStatus = scene.status || "pending";
  const sceneTags = scene.tags || [];
  const sceneAssetIds = scene.asset_ids || [];
  const colors = statusColors[sceneStatus] || statusColors.pending;
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackText, setFeedbackText] = useState(scene.feedback_text || "");
  const [showAssets, setShowAssets] = useState(false);

  // Ensure scene[0] exists for uploaded storyboards
  const ensureScene = async () => {
    if (!sb.scenes || sb.scenes.length === 0) {
      await fetch(`${API}/api/agency/projects/${projectId}/storyboards/${sb.storyboard_id}/scenes/0`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({ visual: sb.title || "Uploaded storyboard", status: "pending", tags: [], asset_ids: [] })
      });
      fetchStoryboards();
    }
  };
  useEffect(() => { ensureScene(); }, []);

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-lg overflow-hidden border border-black/[0.06]">
        <p className="text-sm font-medium px-3 pt-3">{sb.title}</p>
        <img src={`${API}${sb.file_url}`} alt="Storyboard" className="w-full rounded-lg p-2" />

        {/* Status + tags */}
        <div className="px-3 pb-2">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: colors.bg, color: colors.text }}>{sceneStatus.replace("_", " ")}</span>
            {sceneTags.map(t => <span key={t} className="text-xs bg-[#E63946]/15 text-[#E63946] px-2 py-0.5 rounded-full">{t}</span>)}
          </div>

          {/* Quick tags */}
          <div className="flex flex-wrap gap-1 mb-2">
            {tagOptions.map(tag => (
              <button key={tag} onClick={() => {
                const newTags = sceneTags.includes(tag) ? sceneTags.filter(t => t !== tag) : [...sceneTags, tag];
                updateSceneFeedback(sb.storyboard_id, 0, { tags: newTags, status: sceneStatus });
              }} className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${sceneTags.includes(tag) ? "border-[#E63946] text-[#E63946]" : "border-black/[0.06] text-[#141414b2] hover:border-white/20"}`}>{tag}</button>
            ))}
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 mb-2">
            <button onClick={() => setShowAssets(!showAssets)} className={`flex-1 text-xs py-1.5 rounded flex items-center justify-center gap-1 ${showAssets ? "bg-[#8B5CF6]/20 text-[#8B5CF6]" : "bg-[#8B5CF6]/10 text-[#8B5CF6] hover:bg-[#8B5CF6]/20"}`} data-testid="toggle-assets-0">
              <Layers className="w-3 h-3" /> Assets ({sceneAssetIds.length})
            </button>
            {sceneStatus === "changes_requested" ? (
              <button onClick={() => updateSceneFeedback(sb.storyboard_id, 0, { status: "pending", feedback_text: "" })} className="flex-1 text-xs py-1.5 rounded bg-[#E63946]/15 text-[#E63946] hover:bg-[#E63946]/25 flex items-center justify-center gap-1"><Undo2 className="w-3 h-3" /> Undo</button>
            ) : (
              <button onClick={() => setShowFeedback(!showFeedback)} className="flex-1 text-xs py-1.5 rounded bg-[#F59E0B]/15 text-[#F59E0B] hover:bg-[#F59E0B]/25 flex items-center justify-center gap-1"><MessageSquare className="w-3 h-3" /> Feedback</button>
            )}
          </div>

          {/* Asset assignment */}
          {showAssets && assets.length > 0 && (
            <AssetPicker assets={assets} activeIds={sceneAssetIds} API={API} onChange={(ids) => updateSceneAssets(sb.storyboard_id, 0, ids)} />
          )}
          {showAssets && assets.length === 0 && <p className="text-xs text-[#555] py-2 text-center">No assets uploaded. Add assets in the Asset Library above.</p>}

          {/* Feedback form */}
          {showFeedback && (
            <FeedbackForm feedbackText={feedbackText} setFeedbackText={setFeedbackText} onSubmit={() => {
              updateSceneFeedback(sb.storyboard_id, 0, { status: "changes_requested", feedback_text: feedbackText });
              setShowFeedback(false);
            }} onCancel={() => setShowFeedback(false)} />
          )}
          {scene.feedback_text && sceneStatus === "changes_requested" && (
            <div className="bg-[#E63946]/5 rounded-lg p-2 mt-1 border border-[#E63946]/15">
              <p className="text-xs text-[#E63946] font-medium mb-0.5">Feedback:</p>
              <p className="text-xs text-[#ccc]">{scene.feedback_text}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* Scene card for AI-generated storyboards */
function SceneCard({ scene, idx, sb, assets, API, projectId, user, tagOptions, statusColors, expandedScene, setExpandedScene, editingScene, setEditingScene, updateScene, updateSceneAssets, updateSceneFeedback }) {
  const isExpanded = expandedScene === idx;
  const isEditing = editingScene === idx;
  const sceneStatus = scene.status || "pending";
  const sceneTags = scene.tags || [];
  const sceneAssetIds = scene.asset_ids || [];
  const colors = statusColors[sceneStatus] || statusColors.pending;
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackText, setFeedbackText] = useState(scene.feedback_text || "");
  const [showAssets, setShowAssets] = useState(false);

  return (
    <div className="bg-white border border-black/[0.06] rounded-lg overflow-hidden" data-testid={`scene-${idx}`}>
      <button onClick={() => setExpandedScene(isExpanded ? null : idx)} className="w-full flex items-center justify-between p-3 hover:bg-black/[0.04] transition-colors">
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-[#F59E0B] bg-[#F59E0B]/15 w-7 h-7 rounded flex items-center justify-center">{scene.scene_number || idx + 1}</span>
          <span className="text-sm truncate max-w-xs text-left">{scene.visual?.substring(0, 60)}...</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: colors.bg, color: colors.text }}>{sceneStatus.replace("_", " ")}</span>
          {sceneAssetIds.length > 0 && <span className="text-[10px] text-[#8B5CF6] bg-[#8B5CF6]/15 px-1.5 py-0.5 rounded-full">{sceneAssetIds.length} asset{sceneAssetIds.length > 1 ? "s" : ""}</span>}
          {scene.duration && <span className="text-xs text-[#141414b2]">{scene.duration}s</span>}
          {isExpanded ? <ChevronUp className="w-4 h-4 text-[#141414b2]" /> : <ChevronDown className="w-4 h-4 text-[#141414b2]" />}
        </div>
      </button>

      {isExpanded && (
        <div className="p-3 pt-0 space-y-3 border-t border-black/[0.06]">
          {isEditing ? (
            <SceneEditor scene={scene} onSave={(u) => updateScene(sb.storyboard_id, idx, u)} onCancel={() => setEditingScene(null)} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div><span className="text-[#141414b2]">Visual:</span><p className="text-[#ccc] mt-0.5">{scene.visual}</p></div>
                <div><span className="text-[#141414b2]">Dialogue:</span><p className="text-[#ccc] mt-0.5">{scene.dialogue || "—"}</p></div>
                <div><span className="text-[#141414b2]">Emotion:</span><p className="text-[#ccc] mt-0.5">{scene.emotion}</p></div>
                <div><span className="text-[#141414b2]">Camera:</span><p className="text-[#ccc] mt-0.5">{scene.camera || "—"}</p></div>
              </div>
              {!sb.locked && <button onClick={() => setEditingScene(idx)} className="text-xs text-[#F59E0B] hover:underline flex items-center gap-1"><Edit3 className="w-3 h-3" /> Edit Scene</button>}
            </>
          )}

          {/* Tags */}
          {sceneTags.length > 0 && (
            <div className="flex flex-wrap gap-1">{sceneTags.map(t => <span key={t} className="text-xs bg-[#E63946]/15 text-[#E63946] px-2 py-0.5 rounded-full">{t}</span>)}</div>
          )}
          <div className="flex flex-wrap gap-1">
            {tagOptions.map(tag => (
              <button key={tag} onClick={() => {
                const newTags = sceneTags.includes(tag) ? sceneTags.filter(t => t !== tag) : [...sceneTags, tag];
                updateSceneFeedback(sb.storyboard_id, idx, { tags: newTags, status: sceneStatus });
              }} className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${sceneTags.includes(tag) ? "border-[#E63946] text-[#E63946]" : "border-black/[0.06] text-[#141414b2] hover:border-white/20"}`}>{tag}</button>
            ))}
          </div>

          {/* Actions: Assets + Feedback */}
          <div className="flex gap-2">
            <button onClick={() => setShowAssets(!showAssets)} className={`flex-1 text-xs py-1.5 rounded flex items-center justify-center gap-1 ${showAssets ? "bg-[#8B5CF6]/20 text-[#8B5CF6]" : "bg-[#8B5CF6]/10 text-[#8B5CF6] hover:bg-[#8B5CF6]/20"}`} data-testid={`toggle-assets-${idx}`}>
              <Layers className="w-3 h-3" /> Assets ({sceneAssetIds.length})
            </button>
            {sceneStatus === "changes_requested" ? (
              <button onClick={() => updateSceneFeedback(sb.storyboard_id, idx, { status: "pending", feedback_text: "" })} className="flex-1 text-xs py-1.5 rounded bg-[#E63946]/15 text-[#E63946] hover:bg-[#E63946]/25 flex items-center justify-center gap-1"><Undo2 className="w-3 h-3" /> Undo</button>
            ) : (
              <button onClick={() => setShowFeedback(!showFeedback)} className="flex-1 text-xs py-1.5 rounded bg-[#F59E0B]/15 text-[#F59E0B] hover:bg-[#F59E0B]/25 flex items-center justify-center gap-1"><MessageSquare className="w-3 h-3" /> Feedback</button>
            )}
          </div>

          {/* Asset picker */}
          {showAssets && assets.length > 0 && (
            <AssetPicker assets={assets} activeIds={sceneAssetIds} API={API} onChange={(ids) => updateSceneAssets(sb.storyboard_id, idx, ids)} />
          )}
          {showAssets && assets.length === 0 && <p className="text-xs text-[#555] py-2 text-center">No assets uploaded. Add assets in the Asset Library above.</p>}

          {/* Feedback form */}
          {showFeedback && (
            <FeedbackForm feedbackText={feedbackText} setFeedbackText={setFeedbackText} onSubmit={() => {
              updateSceneFeedback(sb.storyboard_id, idx, { status: "changes_requested", feedback_text: feedbackText });
              setShowFeedback(false);
            }} onCancel={() => setShowFeedback(false)} />
          )}
          {scene.feedback_text && sceneStatus === "changes_requested" && (
            <div className="bg-[#E63946]/5 rounded-lg p-2 border border-[#E63946]/15">
              <p className="text-xs text-[#E63946] font-medium mb-0.5">Feedback:</p>
              <p className="text-xs text-[#ccc]">{scene.feedback_text}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* Asset picker — toggle which assets are active in a scene */
function AssetPicker({ assets, activeIds, API, onChange }) {
  const toggle = (id) => {
    const next = activeIds.includes(id) ? activeIds.filter(a => a !== id) : [...activeIds, id];
    onChange(next);
  };
  return (
    <div className="bg-[#8B5CF6]/5 rounded-lg p-2.5 border border-[#8B5CF6]/15 space-y-1.5" data-testid="asset-picker">
      <p className="text-xs font-medium text-[#8B5CF6] mb-1">Toggle assets for this scene:</p>
      <div className="flex flex-wrap gap-2">
        {assets.map(a => {
          const active = activeIds.includes(a.asset_id);
          return (
            <button key={a.asset_id} onClick={() => toggle(a.asset_id)} className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 border transition-all ${active ? "border-[#8B5CF6] bg-[#8B5CF6]/15" : "border-black/[0.06] bg-white opacity-60 hover:opacity-100"}`} data-testid={`asset-toggle-${a.asset_id}`}>
              <img src={`${API}${a.file_url}`} alt={a.label} className="w-6 h-6 rounded object-cover" />
              <span className="text-xs">{a.label}</span>
              {active ? <Check className="w-3 h-3 text-[#8B5CF6]" /> : <Plus className="w-3 h-3 text-[#141414b2]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* Feedback form */
function FeedbackForm({ feedbackText, setFeedbackText, onSubmit, onCancel }) {
  return (
    <div className="bg-[#F59E0B]/5 rounded-lg p-3 border border-[#F59E0B]/20 space-y-2" data-testid="scene-feedback-form">
      <p className="text-xs font-medium text-[#F59E0B]">What changes are needed?</p>
      <textarea value={feedbackText} onChange={e => setFeedbackText(e.target.value)} className="input-field w-full h-16 resize-none text-xs" placeholder="Describe specific changes needed..." data-testid="scene-feedback-text" />
      <div className="flex gap-2">
        <button onClick={onSubmit} className="flex-1 text-xs py-1.5 rounded bg-[#F59E0B] text-black font-medium hover:bg-[#F59E0B]/80" data-testid="submit-scene-feedback">Submit Feedback</button>
        <button onClick={onCancel} className="text-xs text-[#141414b2] px-3">Cancel</button>
      </div>
    </div>
  );
}

/* Scene editor */
function SceneEditor({ scene, onSave, onCancel }) {
  const [form, setForm] = useState({ ...scene });
  return (
    <div className="space-y-2">
      {[{ key: "visual", label: "Visual" }, { key: "dialogue", label: "Dialogue" }, { key: "emotion", label: "Emotion" }, { key: "duration", label: "Duration (s)" }, { key: "camera", label: "Camera" }].map(f => (
        <div key={f.key}>
          <label className="text-xs text-[#141414b2]">{f.label}</label>
          <input className="input-field w-full text-xs mt-0.5" value={form[f.key] || ""} onChange={e => setForm({ ...form, [f.key]: e.target.value })} />
        </div>
      ))}
      <div className="flex gap-2 pt-1">
        <button onClick={() => onSave(form)} className="btn-primary text-xs px-4 py-1.5">Save</button>
        <button onClick={onCancel} className="text-xs text-[#141414b2] hover:text-[#141414]">Cancel</button>
      </div>
    </div>
  );
}
