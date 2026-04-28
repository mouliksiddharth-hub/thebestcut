import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAgency } from "./AgencyLayout";
import {
  ArrowLeft, Lock, Unlock, CheckCircle2, AlertCircle, Clock, ChevronRight,
  Upload, Send, Sparkles, MessageSquare, Loader, UserCheck, BarChart3,
  Trash2, FileText, Edit3, ChevronDown, User
} from "lucide-react";
import StoryboardStage from "./StoryboardStage";
import ScriptStage from "./ScriptStage";
import CharacterStage from "./CharacterStage";
import ProductionStage from "./ProductionStage";
import DeliveryStage from "./DeliveryStage";
import ResetStageButton from "./ResetStageButton";
import TimelineView from "./TimelineView";
import PMAssistant from "./PMAssistant";
import ApprovalReminders from "./ApprovalReminders";
import VendorControlLayer from "./VendorControlLayer";
import CommunicationPanel from "./CommunicationPanel";
import CompareView from "./CompareView";
import GlobalChat from "./GlobalChat";

const STAGES = ["brief", "script", "character", "storyboard", "production", "delivery"];
const STAGE_LABELS = {
  brief: "Brief", character: "Character", storyboard: "Storyboard",
  script: "Script", production: "Production", delivery: "Delivery"
};
const STAGE_COLORS = {
  brief: "#3B82F6", character: "#8B5CF6", storyboard: "#F59E0B",
  script: "#10B981", production: "#E63946", delivery: "#06B6D4"
};

const STATUS_ICONS = {
  locked: Lock,
  active: Clock,
  completed: CheckCircle2,
  changes_requested: AlertCircle,
  rejected: AlertCircle,
};

export default function ProjectView() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { user, agencyRole } = useAgency();
  const isClient = agencyRole === "client";
  const [project, setProject] = useState(null);
  const [activeStage, setActiveStage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("pipeline"); // "pipeline" | "timeline"
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState("");
  const [activeVendor, setActiveVendor] = useState("all"); // "all" | vendor email
  const [assignments, setAssignments] = useState([]);
  const [vendorDropOpen, setVendorDropOpen] = useState(false);
  const [commPanelOpen, setCommPanelOpen] = useState(true);
  const [showCompare, setShowCompare] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchProject(); fetchAssignments(); }, [projectId]);

  const fetchAssignments = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/assignments`, { credentials: "include" });
      const data = await res.json();
      setAssignments(Array.isArray(data) ? data : []);
    } catch (e) { console.error(e); }
  };

  const fetchProject = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}`, { credentials: "include" });
      const data = await res.json();
      setProject(data);
      setActiveStage(data.current_stage);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  if (loading) return <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>;
  if (!project) return <div className="text-center py-20 text-[#141414b2]">Project not found</div>;

  const stages = project.stages || {};

  return (
    <div className="max-w-7xl mx-auto space-y-6" data-testid="project-view">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate("/agency/projects")} className="text-[#141414b2] hover:text-[#141414]">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            {editingName ? (
              <div className="flex items-center gap-2">
                <input
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  onKeyDown={async e => {
                    if (e.key === "Enter" && newName.trim()) {
                      await fetch(`${API}/api/agency/projects/${projectId}/rename`, {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({ name: newName.trim() })
                      });
                      setEditingName(false);
                      fetchProject();
                    } else if (e.key === "Escape") {
                      setEditingName(false);
                    }
                  }}
                  className="bg-black/[0.04] border border-white/20 rounded-lg px-3 py-1 text-xl font-bold text-white focus:outline-none focus:border-[#8B5CF6]/50"
                  autoFocus
                  data-testid="rename-input"
                />
                <button
                  onClick={async () => {
                    if (newName.trim()) {
                      await fetch(`${API}/api/agency/projects/${projectId}/rename`, {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({ name: newName.trim() })
                      });
                      setEditingName(false);
                      fetchProject();
                    }
                  }}
                  className="text-xs px-2 py-1 rounded bg-[#10B981] text-white hover:bg-[#10B981]/80"
                  data-testid="rename-save"
                >
                  Save
                </button>
                <button onClick={() => setEditingName(false)} className="text-xs text-[#141414b2] hover:text-[#141414]" data-testid="rename-cancel">
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 group/name">
                <h1 className="text-xl font-bold">{project.name}</h1>
                <button
                  onClick={() => { setNewName(project.name); setEditingName(true); }}
                  className="opacity-0 group-hover/name:opacity-100 text-[#141414b2] hover:text-[#141414] transition-opacity"
                  data-testid="rename-trigger"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {project.client_name && <p className="text-sm text-[#141414b2]">{project.client_name}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-white rounded-lg p-0.5 border border-black/[0.06]" data-testid="view-mode-toggle">
            <button
              onClick={() => { setViewMode("pipeline"); setShowCompare(false); }}
              className={`text-xs px-3 py-1.5 rounded-md transition-colors font-medium ${
                viewMode === "pipeline" && !showCompare ? "bg-black/[0.06] text-white" : "text-[#141414b2] hover:text-[#141414]"
              }`}
              data-testid="view-mode-pipeline"
            >
              Pipeline
            </button>
            <button
              onClick={() => { setViewMode("timeline"); setShowCompare(false); }}
              className={`text-xs px-3 py-1.5 rounded-md transition-colors font-medium flex items-center gap-1.5 ${
                viewMode === "timeline" ? "bg-black/[0.06] text-white" : "text-[#141414b2] hover:text-[#141414]"
              }`}
              data-testid="view-mode-timeline"
            >
              <Clock className="w-3 h-3" /> Timeline
            </button>
          </div>
          {assignments.length > 1 && (
            <button
              onClick={() => setShowCompare(!showCompare)}
              className={`text-xs px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-colors border ${
                showCompare ? "bg-[#8B5CF6] text-white border-[#8B5CF6]" : "text-[#141414b2] border-black/[0.06] hover:bg-[#f2f1ee]"
              }`}
              data-testid="compare-vendors-btn"
            >
              Compare
            </button>
          )}
        </div>
      </div>

      {showCompare ? (
        <CompareView projectId={projectId} onClose={() => setShowCompare(false)} />
      ) : viewMode === "timeline" ? (
        <TimelineView projectId={projectId} />
      ) : (
        <>
          {/* Client Feedback Mode Banner */}
          {isClient && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B82F6]/10 border border-[#3B82F6]/20" data-testid="client-feedback-banner">
              <div className="w-2 h-2 rounded-full bg-[#3B82F6] animate-pulse" />
              <span className="text-xs font-semibold text-[#3B82F6]">Client Feedback Mode</span>
              <span className="text-xs text-[#3B82F6]/60">— You can comment and approve/reject, but cannot edit content</span>
            </div>
          )}

          {/* Vendor Control Layer */}
          <VendorControlLayer projectId={projectId} onVendorClick={(email) => setActiveVendor(email)} />

          {/* Vendor Switch Dropdown */}
          {assignments.length > 0 && (
            <div className="relative" data-testid="vendor-switch">
              <button
                onClick={() => setVendorDropOpen(!vendorDropOpen)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-black/[0.06] bg-white hover:bg-[#f2f1ee] transition-colors text-sm font-medium"
                data-testid="vendor-dropdown-btn"
              >
                <User className="w-4 h-4 text-[#141414]/40" />
                {activeVendor === "all" ? "All Vendors" : assignments.find(a => a.vendor_email === activeVendor)?.vendor_email?.split("@")[0] || activeVendor}
                <ChevronDown className={`w-3.5 h-3.5 text-[#141414]/40 transition-transform ${vendorDropOpen ? "rotate-180" : ""}`} />
              </button>
              {vendorDropOpen && (
                <div className="absolute top-full left-0 mt-1 bg-white rounded-xl border border-black/[0.06] shadow-lg z-30 min-w-[200px] py-1" onClick={() => setVendorDropOpen(false)}>
                  <button
                    onClick={() => setActiveVendor("all")}
                    className={`w-full text-left px-4 py-2 text-sm hover:bg-[#f2f1ee] transition-colors ${activeVendor === "all" ? "font-semibold text-[#E63946]" : "text-[#141414]"}`}
                    data-testid="vendor-option-all"
                  >
                    All Vendors
                  </button>
                  {[...new Set(assignments.map(a => a.vendor_email))].map(email => (
                    <button
                      key={email}
                      onClick={() => setActiveVendor(email)}
                      className={`w-full text-left px-4 py-2 text-sm hover:bg-[#f2f1ee] transition-colors flex items-center justify-between ${activeVendor === email ? "font-semibold text-[#E63946]" : "text-[#141414]"}`}
                      data-testid={`vendor-option-${email}`}
                    >
                      <span>{email.split("@")[0]}</span>
                      <span className="text-[10px] text-[#141414]/30">{assignments.filter(a => a.vendor_email === email).length} stages</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Stage Pipeline Bar */}
          <div className="card p-4">
        <div className="flex items-center gap-1">
          {STAGES.map((stage, idx) => {
            const stageData = stages[stage] || {};
            const isActive = stage === activeStage;
            const isCompleted = stageData.approved;
            const prevStagesApproved = STAGES.slice(0, idx).every(s => (stages[s] || {}).approved);
            const isLocked = idx > 0 && !prevStagesApproved;
            const color = STAGE_COLORS[stage];
            const StatusIcon = STATUS_ICONS[stageData.status] || Clock;

            // Vendor context for this stage
            const stageAssignments = assignments.filter(a => a.stage === stage);
            const filteredAssignments = activeVendor === "all" ? stageAssignments : stageAssignments.filter(a => a.vendor_email === activeVendor);

            return (
              <div key={stage} className="flex items-center flex-1">
                <button
                  onClick={() => !isLocked && setActiveStage(stage)}
                  disabled={isLocked}
                  className={`flex-1 flex flex-col gap-1 px-3 py-2.5 rounded-lg text-sm transition-all ${
                    isActive ? "ring-2" : ""
                  } ${isLocked ? "opacity-40 cursor-not-allowed" : "cursor-pointer hover:bg-black/[0.04]"}`}
                  style={{
                    background: isActive ? `${color}15` : "transparent",
                    ringColor: color
                  }}
                  data-testid={`stage-btn-${stage}`}
                >
                  <div className="flex items-center gap-2 w-full">
                    <StatusIcon className="w-4 h-4 flex-shrink-0" style={{ color: isCompleted ? "#10B981" : isLocked ? "#555" : color }} />
                    <span className={`truncate ${isActive ? "font-medium" : "text-[#141414b2]"}`} style={{ color: isActive ? color : undefined }}>
                      {STAGE_LABELS[stage]}
                    </span>
                  </div>
                  {/* Per-vendor indicators */}
                  {filteredAssignments.length > 0 && (
                    <div className="flex items-center gap-1 ml-6">
                      {filteredAssignments.map((a) => (
                        <div
                          key={a.vendor_email}
                          className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/[0.04] text-[9px]"
                          title={a.vendor_email}
                        >
                          <div className={`w-1.5 h-1.5 rounded-full ${a.status === "completed" ? "bg-[#10B981]" : a.status === "needs_revision" ? "bg-[#E63946]" : "bg-[#F59E0B]"}`} />
                          <span className="text-[#141414]/50 truncate max-w-[50px]">{a.vendor_email.split("@")[0]}</span>
                          <span className="text-[#141414]/30">{a.completed_at ? "v2" : "v1"}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </button>
                {idx < STAGES.length - 1 && (
                  <ChevronRight className="w-4 h-4 text-[#333] flex-shrink-0 mx-0.5" />
                )}
              </div>
            );
          })}
        </div>

        {/* All Vendors — stacked cards per active stage */}
        {activeVendor === "all" && assignments.filter(a => a.stage === activeStage).length > 1 && (
          <div className="mt-3 pt-3 border-t border-black/[0.06]">
            <p className="text-[10px] uppercase tracking-wider text-[#141414]/40 font-semibold mb-2">Vendors on {STAGE_LABELS[activeStage]}</p>
            <div className="flex gap-2 flex-wrap">
              {assignments.filter(a => a.stage === activeStage).map((a) => (
                <button
                  key={a.vendor_email}
                  onClick={() => setActiveVendor(a.vendor_email)}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg border border-black/[0.06] hover:border-black/[0.12] transition-colors text-xs bg-white"
                  data-testid={`stage-vendor-${a.vendor_email}`}
                >
                  <div className="w-6 h-6 rounded-full bg-[#8B5CF6]/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-[10px] font-bold text-[#8B5CF6]">{a.vendor_email[0].toUpperCase()}</span>
                  </div>
                  <div className="text-left">
                    <p className="font-medium">{a.vendor_email.split("@")[0]}</p>
                    <p className="text-[10px] text-[#141414]/40">{a.status} · {a.completed_at ? "v2" : "v1"}</p>
                  </div>
                  <div className={`w-2 h-2 rounded-full ml-1 ${a.status === "completed" ? "bg-[#10B981]" : a.status === "needs_revision" ? "bg-[#E63946]" : "bg-[#F59E0B]"}`} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Active Stage Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          {activeStage === "brief" && <BriefStage projectId={projectId} project={project} onUpdate={fetchProject} user={user} isClient={isClient} />}
          {activeStage === "script" && <ScriptStage projectId={projectId} project={project} onUpdate={fetchProject} user={user} isClient={isClient} />}
          {activeStage === "character" && <CharacterStage projectId={projectId} project={project} onUpdate={fetchProject} user={user} isClient={isClient} />}
          {activeStage === "storyboard" && <StoryboardStage projectId={projectId} project={project} onUpdate={fetchProject} user={user} isClient={isClient} />}
          {activeStage === "production" && <ProductionStage projectId={projectId} project={project} onUpdate={fetchProject} user={user} isClient={isClient} />}
          {activeStage === "delivery" && <DeliveryStage projectId={projectId} project={project} onUpdate={fetchProject} user={user} isClient={isClient} />}
        </div>

        <div className={`${commPanelOpen ? "space-y-4" : "hidden lg:block lg:w-0"}`}>
          <ApprovalReminders projectId={projectId} />
          <ApprovalCard stage={activeStage} stageData={stages[activeStage]} projectId={projectId} onUpdate={fetchProject} />
          <VendorAssignment projectId={projectId} stage={activeStage} />
          <CommunicationPanel projectId={projectId} stage={activeStage} user={user} collapsed={!commPanelOpen} onToggle={() => setCommPanelOpen(!commPanelOpen)} />
        </div>
      </div>
        </>
      )}

      {/* AI Project Manager - always available */}
      <PMAssistant projectId={projectId} />

      {/* Global Chat — floating */}
      <GlobalChat projectId={projectId} user={user} />
    </div>
  );
}

// ============ BRIEF STAGE ============
function BriefStage({ projectId, project, onUpdate, user }) {
  const [brief, setBrief] = useState(null);
  const [rawText, setRawText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [editing, setEditing] = useState({});
  const [attachments, setAttachments] = useState([]);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingBG, setUploadingBG] = useState(false);
  const [summarizingBG, setSummarizingBG] = useState(false);
  const [bgText, setBgText] = useState("");
  const videoFileRef = useRef(null);
  const bgFileRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchBrief(); fetchAttachments(); }, [projectId]);

  const fetchBrief = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/brief`, { credentials: "include" });
    const data = await res.json();
    if (data.brief_id) setBrief(data);
  };

  const fetchAttachments = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/brief/attachments`, { credentials: "include" });
    setAttachments(await res.json());
  };

  const submitBrief = async () => {
    if (!rawText.trim()) return;
    setParsing(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/brief`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ raw_text: rawText })
      });
      const data = await res.json();
      setBrief(data);
    } catch (err) { console.error(err); }
    finally { setParsing(false); }
  };

  const updateField = async (field, value) => {
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/brief/fields`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ [field]: value })
      });
      setBrief(prev => ({
        ...prev,
        parsed_data: { ...prev.parsed_data, [field]: value }
      }));
      setEditing(prev => ({ ...prev, [field]: false }));
    } catch (err) { console.error(err); }
  };

  const uploadRefVideo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("notes", "");
      const res = await fetch(`${API}/api/agency/projects/${projectId}/brief/reference-video`, {
        method: "POST", credentials: "include", body: formData
      });
      if (!res.ok) {
        const err = await res.json();
        alert(err.detail || "Upload failed");
      }
      fetchAttachments();
    } catch (err) { console.error(err); }
    finally { setUploadingVideo(false); }
  };

  const uploadBrandGuidelines = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBG(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      await fetch(`${API}/api/agency/projects/${projectId}/brief/brand-guidelines`, {
        method: "POST", credentials: "include", body: formData
      });
      fetchAttachments();
    } catch (err) { console.error(err); }
    finally { setUploadingBG(false); }
  };

  const summarizeBG = async () => {
    setSummarizingBG(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/brief/brand-guidelines/summarize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ text: bgText })
      });
      await res.json();
      setBgText("");
      fetchAttachments();
    } catch (err) { console.error(err); }
    finally { setSummarizingBG(false); }
  };

  const deleteAttachment = async (attId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/brief/attachments/${attId}`, {
      method: "DELETE", credentials: "include"
    });
    fetchAttachments();
  };

  const refVideos = attachments.filter(a => a.type === "reference_video");
  const brandGuidelines = attachments.find(a => a.type === "brand_guidelines");

  if (!brief) {
    return (
      <div className="card p-6" data-testid="brief-intake">
        <h2 className="text-lg font-bold mb-1">Brief Intake</h2>
        <p className="text-sm text-[#141414b2] mb-4">Paste or type the project brief. AI will extract structured information.</p>
        <textarea
          value={rawText}
          onChange={e => setRawText(e.target.value)}
          className="input-field w-full h-48 resize-none mb-4 font-mono text-sm"
          placeholder="Paste your creative brief here..."
          data-testid="brief-textarea"
        />
        <button onClick={submitBrief} disabled={parsing || !rawText.trim()} className="btn-primary w-full py-3 flex items-center justify-center gap-2" data-testid="parse-brief-btn">
          {parsing ? <><Loader className="w-4 h-4 animate-spin" /> AI is parsing...</> : <><Sparkles className="w-4 h-4" /> Parse with AI</>}
        </button>
      </div>
    );
  }

  const fields = [
    { key: "character_profile", label: "Character Profile" },
    { key: "tone", label: "Tone" },
    { key: "platform", label: "Platform" },
    { key: "target_audience", label: "Target Audience" },
    { key: "visual_references", label: "Visual References" },
    { key: "key_message", label: "Key Message" },
    { key: "brand_values", label: "Brand Values" },
  ];

  return (
    <div className="space-y-4" data-testid="brief-parsed">
      {/* Stage Header with Reset */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Brief</h2>
        <ResetStageButton projectId={projectId} stage="brief" onReset={() => { setBrief(null); setAttachments([]); onUpdate(); }} />
      </div>
      {/* AI Summary */}
      <div className="card p-5 border-l-4 border-[#3B82F6]">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-4 h-4 text-[#3B82F6]" />
          <span className="text-sm font-medium text-[#3B82F6]">AI Summary</span>
        </div>
        <p className="text-sm text-[#ccc]">{brief.ai_summary}</p>
      </div>

      {/* Reference Videos */}
      <div className="card p-5" data-testid="reference-videos-section">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-bold text-sm">Reference Videos</h3>
            <p className="text-xs text-[#141414b2]">Up to 3 reference videos for style, tone, and pacing</p>
          </div>
          {refVideos.length < 3 && (
            <>
              <input type="file" ref={videoFileRef} className="hidden" accept="video/*" onChange={uploadRefVideo} />
              <button onClick={() => videoFileRef.current?.click()} disabled={uploadingVideo} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1" data-testid="upload-ref-video-btn">
                {uploadingVideo ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                Upload ({refVideos.length}/3)
              </button>
            </>
          )}
        </div>
        {refVideos.length === 0 ? (
          <p className="text-xs text-[#555] text-center py-4">No reference videos yet</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {refVideos.map(vid => (
              <div key={vid.attachment_id} className="bg-white rounded-lg border border-black/[0.06] overflow-hidden relative group" data-testid={`ref-video-${vid.attachment_id}`}>
                <video src={`${API}${vid.file_url}`} className="w-full aspect-video object-contain bg-black" controls data-testid={`ref-video-player-${vid.attachment_id}`} />
                <div className="p-2 flex items-center justify-between">
                  <p className="text-xs text-[#141414b2] truncate">{vid.original_name}</p>
                  {user?.user_id === vid.uploaded_by && (
                    <button onClick={() => deleteAttachment(vid.attachment_id)} className="text-[#141414b2] hover:text-[#E63946] opacity-0 group-hover:opacity-100 transition-opacity" data-testid={`delete-ref-video-${vid.attachment_id}`}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Brand Guidelines */}
      <div className="card p-5" data-testid="brand-guidelines-section">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-bold text-sm">Brand Guidelines</h3>
            <p className="text-xs text-[#141414b2]">Upload brand guidelines for the production team</p>
          </div>
          <input type="file" ref={bgFileRef} className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt" onChange={uploadBrandGuidelines} />
          <button onClick={() => bgFileRef.current?.click()} disabled={uploadingBG} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1" data-testid="upload-brand-guidelines-btn">
            {uploadingBG ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
            {brandGuidelines ? "Replace" : "Upload"}
          </button>
        </div>

        {brandGuidelines ? (
          <div className="bg-white rounded-lg border border-black/[0.06] p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-[#8B5CF6]/15 rounded-lg flex items-center justify-center">
                  <FileText className="w-4 h-4 text-[#8B5CF6]" />
                </div>
                <div>
                  <p className="text-sm font-medium">{brandGuidelines.original_name}</p>
                  <a href={`${API}${brandGuidelines.file_url}`} target="_blank" rel="noopener noreferrer" className="text-xs text-[#3B82F6] hover:underline">View file</a>
                </div>
              </div>
              {user?.user_id === brandGuidelines.uploaded_by && (
                <button onClick={() => deleteAttachment(brandGuidelines.attachment_id)} className="text-[#141414b2] hover:text-[#E63946]" data-testid="delete-brand-guidelines">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* AI Summary */}
            {brandGuidelines.ai_summary ? (
              <div className="bg-[#8B5CF6]/10 rounded-lg p-3 mb-3">
                <p className="text-xs font-medium text-[#8B5CF6] mb-1">Brand Guidelines Summary</p>
                <p className="text-xs text-[#ccc] whitespace-pre-wrap">{brandGuidelines.ai_summary}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-[#141414b2]">Paste key brand guidelines text for AI to summarize:</p>
                <textarea
                  value={bgText} onChange={e => setBgText(e.target.value)}
                  className="input-field w-full h-20 resize-none text-xs"
                  placeholder="Paste brand guidelines text (colors, fonts, tone, dos/don'ts)..."
                  data-testid="brand-guidelines-text"
                />
                <button onClick={summarizeBG} disabled={summarizingBG} className="text-xs px-3 py-1.5 rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6] hover:bg-[#8B5CF6]/25 flex items-center gap-1" data-testid="summarize-bg-btn">
                  {summarizingBG ? <Loader className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  AI Summarize
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#555] text-center py-4">No brand guidelines uploaded</p>
        )}
      </div>

      {/* Parsed Fields */}
      <div className="card p-5">
        <h3 className="font-bold mb-4">Extracted Brief Data</h3>
        <div className="space-y-4">
          {fields.map(field => {
            const value = brief.parsed_data?.[field.key] || "";
            const isEditing = editing[field.key];
            return (
              <div key={field.key} data-testid={`brief-field-${field.key}`}>
                <label className="text-xs text-[#141414b2] font-medium uppercase tracking-wider">{field.label}</label>
                {isEditing ? (
                  <div className="flex gap-2 mt-1">
                    <input
                      type="text" defaultValue={value}
                      className="input-field flex-1 text-sm"
                      onKeyDown={e => { if (e.key === "Enter") updateField(field.key, e.target.value); }}
                      autoFocus
                    />
                    <button onClick={() => setEditing(prev => ({ ...prev, [field.key]: false }))} className="text-xs text-[#141414b2]">Cancel</button>
                  </div>
                ) : (
                  <p
                    className="text-sm mt-0.5 cursor-pointer hover:bg-black/[0.04] px-2 py-1 rounded -mx-2 transition-colors"
                    onClick={() => setEditing(prev => ({ ...prev, [field.key]: true }))}
                  >
                    {value || <span className="text-[#555] italic">Click to edit</span>}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Raw Brief */}
      <details className="card p-5">
        <summary className="text-sm font-medium cursor-pointer text-[#141414b2] hover:text-[#141414]">View Raw Brief</summary>
        <pre className="mt-3 text-xs text-[#141414b2] whitespace-pre-wrap font-mono">{brief.raw_text}</pre>
      </details>
    </div>
  );
}

// ============ APPROVAL CARD ============
function ApprovalCard({ stage, stageData, projectId, onUpdate }) {
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showVendorSuggestion, setShowVendorSuggestion] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  if (!stageData || stageData.status === "locked") return null;

  const needsLock = ["character", "storyboard", "script"].includes(stage);

  const approve = async (approved, action = "") => {
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/stages/${stage}/approve`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ approved, notes, action })
      });
      if (!res.ok) {
        const err = await res.json();
        setError(err.detail || "Approval failed");
        return;
      }
      const data = await res.json();
      if (data.suggest_vendor_invite) {
        setShowVendorSuggestion(true);
      }
      setNotes("");
      onUpdate();
    } catch (err) { console.error(err); }
    finally { setSubmitting(false); }
  };

  const isLastStage = stage === "delivery";

  return (
    <div className="card p-5" data-testid="approval-card">
      <h3 className="font-bold mb-1">Approval Gate</h3>
      <p className="text-xs text-[#141414b2] mb-3">
        {stageData.approved
          ? `Approved on ${new Date(stageData.approved_at).toLocaleDateString()}`
          : needsLock
          ? "Lock a final selection, then approve to unlock the next step"
          : isLastStage
          ? "Approve to mark the project as complete"
          : "Approve this stage to unlock the next step"}
      </p>

      {error && (
        <div className="bg-[#E63946]/15 text-[#E63946] text-xs p-2.5 rounded-lg mb-3" data-testid="approval-error">
          {error}
        </div>
      )}

      {showVendorSuggestion && (
        <div className="bg-[#8B5CF6]/10 text-[#8B5CF6] text-xs p-3 rounded-lg mb-3" data-testid="vendor-suggestion">
          <p className="font-medium mb-1">Invite vendors?</p>
          <p className="text-[#ccc]">Brief is approved. Consider inviting vendors for upcoming stages.</p>
          <div className="flex gap-2 mt-2">
            <a href="/agency/vendors" className="text-xs text-[#8B5CF6] underline">Go to Vendors</a>
            <button onClick={() => setShowVendorSuggestion(false)} className="text-xs text-[#141414b2]">Skip</button>
          </div>
        </div>
      )}

      {stageData.approved ? (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#10B981]">
            <CheckCircle2 className="w-5 h-5" />
            <span className="text-sm font-medium">Stage Approved</span>
          </div>
          <button
            onClick={async () => {
              setSubmitting(true);
              try {
                const res = await fetch(`${API}/api/agency/projects/${projectId}/stages/${stage}/unlock`, {
                  method: "PUT", credentials: "include"
                });
                if (!res.ok) { const err = await res.json(); setError(err.detail || "Unlock failed"); return; }
                onUpdate();
              } catch (err) { console.error(err); }
              finally { setSubmitting(false); }
            }}
            disabled={submitting}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F59E0B]/15 text-[#F59E0B] text-xs font-medium hover:bg-[#F59E0B]/25 transition-colors"
            data-testid="unlock-stage-btn"
          >
            <Unlock className="w-3.5 h-3.5" /> {submitting ? "..." : "Unlock Stage"}
          </button>
        </div>
      ) : (
        <>
          <textarea
            value={notes} onChange={e => setNotes(e.target.value)}
            className="input-field w-full h-20 resize-none mb-3 text-sm"
            placeholder="Optional notes..."
          />
          <div className="flex gap-2">
            <button
              onClick={() => approve(true, "approve")} disabled={submitting}
              className="flex-1 py-2.5 rounded-lg bg-[#10B981] text-white text-sm font-medium hover:bg-[#10B981]/80 transition-colors"
              data-testid="approve-stage-btn"
            >
              {submitting ? "..." : "Approve"}
            </button>
            <button
              onClick={() => approve(false, "request_changes")} disabled={submitting}
              className="flex-1 py-2.5 rounded-lg bg-[#F59E0B]/15 text-[#F59E0B] text-sm font-medium hover:bg-[#F59E0B]/25 transition-colors"
              data-testid="request-changes-btn"
            >
              Changes
            </button>
            <button
              onClick={() => approve(false, "reject")} disabled={submitting}
              className="py-2.5 px-4 rounded-lg bg-[#E63946]/10 text-[#E63946] text-sm font-medium hover:bg-[#E63946]/20 transition-colors"
              data-testid="reject-stage-btn"
            >
              Reject
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ============ COMMENTS PANEL ============
function CommentsPanel({ projectId, stage, user }) {
  const [comments, setComments] = useState([]);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchComments(); }, [projectId, stage]);

  const fetchComments = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/comments?stage=${stage}`, { credentials: "include" });
    setComments(await res.json());
  };

  const addComment = async () => {
    if (!text.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ stage, text, mentions: [] })
      });
      setText("");
      fetchComments();
    } catch (err) { console.error(err); }
    finally { setSubmitting(false); }
  };

  const deleteComment = async (commentId) => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/comments/${commentId}`, {
      method: "DELETE", credentials: "include"
    });
    if (res.ok) fetchComments();
  };

  return (
    <div className="card p-5" data-testid="comments-panel">
      <h3 className="font-bold mb-3 flex items-center gap-2">
        <MessageSquare className="w-4 h-4" /> Comments
      </h3>

      <div className="space-y-3 max-h-80 overflow-y-auto mb-4">
        {comments.length === 0 ? (
          <p className="text-xs text-[#555] text-center py-4">No comments yet</p>
        ) : (
          comments.map(c => (
            <div key={c.comment_id} className="flex gap-2 group/comment" data-testid={`comment-${c.comment_id}`}>
              {c.author_picture ? (
                <img src={c.author_picture} alt="" className="w-6 h-6 rounded-full flex-shrink-0 mt-0.5" />
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#E63946]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-[#E63946] text-xs font-bold">{c.author_name?.[0]}</span>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium">{c.author_name}</span>
                  <span className="text-xs text-[#555]">{new Date(c.created_at).toLocaleDateString()}</span>
                  {user?.user_id === c.author_id && (
                    <button
                      onClick={() => deleteComment(c.comment_id)}
                      className="opacity-0 group-hover/comment:opacity-100 transition-opacity text-[#141414b2] hover:text-[#E63946]"
                      data-testid={`delete-comment-${c.comment_id}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <p className="text-sm text-[#ccc] mt-0.5">{c.text}</p>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="flex gap-2">
        <input
          type="text" value={text} onChange={e => setText(e.target.value)}
          className="input-field flex-1 text-sm"
          placeholder="Add a comment..."
          onKeyDown={e => e.key === "Enter" && addComment()}
          data-testid="comment-input"
        />
        <button onClick={addComment} disabled={submitting || !text.trim()} className="btn-primary px-3" data-testid="send-comment-btn">
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// ============ VENDOR ASSIGNMENT ============
function VendorAssignment({ projectId, stage }) {
  const [assignments, setAssignments] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [selectedVendor, setSelectedVendor] = useState("");
  const [assigning, setAssigning] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => {
    fetch(`${API}/api/agency/projects/${projectId}/assignments`, { credentials: "include" })
      .then(r => r.json()).then(setAssignments);
    fetch(`${API}/api/agency/vendors`, { credentials: "include" })
      .then(r => r.json()).then(setVendors);
  }, [projectId, stage]);

  const currentAssignment = assignments.find(a => a.stage === stage);

  const assign = async () => {
    if (!selectedVendor) return;
    setAssigning(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/stages/${stage}/assign`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ vendor_email: selectedVendor })
      });
      const res = await fetch(`${API}/api/agency/projects/${projectId}/assignments`, { credentials: "include" });
      setAssignments(await res.json());
      setSelectedVendor("");
    } catch (err) { console.error(err); }
    finally { setAssigning(false); }
  };

  return (
    <div className="card p-5" data-testid="vendor-assignment">
      <h3 className="font-bold mb-3 flex items-center gap-2">
        <UserCheck className="w-4 h-4" /> Vendor
      </h3>
      {currentAssignment ? (
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-[#8B5CF6]/15 rounded-full flex items-center justify-center">
            <span className="text-[#8B5CF6] text-xs font-bold">{currentAssignment.vendor_email[0].toUpperCase()}</span>
          </div>
          <div>
            <p className="text-sm">{currentAssignment.vendor_email}</p>
            <p className="text-xs text-[#141414b2]">{currentAssignment.status}</p>
          </div>
        </div>
      ) : vendors.length > 0 ? (
        <div className="flex gap-2">
          <select value={selectedVendor} onChange={e => setSelectedVendor(e.target.value)} className="input-field flex-1 text-sm">
            <option value="">Assign vendor...</option>
            {vendors.map(v => <option key={v.email} value={v.email}>{v.name || v.email}</option>)}
          </select>
          <button onClick={assign} disabled={assigning || !selectedVendor} className="btn-primary text-xs px-3" data-testid="assign-vendor-btn">
            Assign
          </button>
        </div>
      ) : (
        <p className="text-xs text-[#555]">No vendors invited yet</p>
      )}
    </div>
  );
}

// ============ AI FEEDBACK SUMMARY ============
function FeedbackSummary({ projectId }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  const generate = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/feedback-summary`, {
        method: "POST", credentials: "include"
      });
      setSummary(await res.json());
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  return (
    <div className="card p-5" data-testid="feedback-summary">
      <h3 className="font-bold mb-3 flex items-center gap-2">
        <BarChart3 className="w-4 h-4" /> AI Summary
      </h3>
      {summary ? (
        <div className="space-y-2">
          <p className="text-sm text-[#ccc]">{summary.summary}</p>
          {summary.key_themes?.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {summary.key_themes.map((t, i) => (
                <span key={i} className="text-xs bg-[#3B82F6]/15 text-[#3B82F6] px-2 py-0.5 rounded">{t}</span>
              ))}
            </div>
          )}
          {summary.action_items?.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-[#141414b2] font-medium">Action Items:</p>
              {summary.action_items.map((a, i) => (
                <p key={i} className="text-xs text-[#ccc]">• {a}</p>
              ))}
            </div>
          )}
          <button onClick={generate} className="text-xs text-[#3B82F6] hover:underline mt-1">Refresh</button>
        </div>
      ) : (
        <button onClick={generate} disabled={loading} className="w-full text-xs py-2 rounded-lg bg-[#3B82F6]/15 text-[#3B82F6] hover:bg-[#3B82F6]/25 flex items-center justify-center gap-1" data-testid="generate-summary-btn">
          {loading ? <Loader className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
          Summarize Feedback
        </button>
      )}
    </div>
  );
}
