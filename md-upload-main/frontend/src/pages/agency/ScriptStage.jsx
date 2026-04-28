import { useState, useEffect, useRef } from "react";
import { Sparkles, Loader, Edit3, Trash2, FileText, ArrowLeftRight, Lock, Upload, PenLine, Wand2, ChevronDown, ChevronUp, BookOpen, List } from "lucide-react";
import ResetStageButton from "./ResetStageButton";

export default function ScriptStage({ projectId, project, onUpdate, user }) {
  const [scripts, setScripts] = useState([]);
  const [references, setReferences] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [activeVersion, setActiveVersion] = useState(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareVersion, setCompareVersion] = useState(null);
  const [editingLine, setEditingLine] = useState(null);
  const [showWriter, setShowWriter] = useState(false);
  const [writerText, setWriterText] = useState("");
  const [writerTitle, setWriterTitle] = useState("");
  const [submittingWriter, setSubmittingWriter] = useState(false);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [uploadingScript, setUploadingScript] = useState(false);
  const [expandedRef, setExpandedRef] = useState(null);
  const [viewMode, setViewMode] = useState("read"); // "read" or "edit"
  const fileRef = useRef(null);
  const refFileRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchScripts(); fetchReferences(); }, [projectId]);

  const fetchScripts = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/scripts`, { credentials: "include" });
    const data = await res.json();
    setScripts(data);
    if (data.length > 0 && !activeVersion) setActiveVersion(data[0].script_id);
  };

  const fetchReferences = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/script/references`, { credentials: "include" });
    setReferences(await res.json());
  };

  const generateScript = async () => {
    setGenerating(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/script/generate`, { method: "POST", credentials: "include" });
      fetchScripts();
    } catch (err) { console.error(err); }
    finally { setGenerating(false); }
  };

  const enhanceScript = async (scriptId) => {
    setEnhancing(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/script/enhance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ script_id: scriptId })
      });
      fetchScripts();
    } catch (err) { console.error(err); }
    finally { setEnhancing(false); }
  };

  const uploadScript = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingScript(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      await fetch(`${API}/api/agency/projects/${projectId}/script/upload`, {
        method: "POST", credentials: "include", body: formData
      });
      fetchScripts();
    } catch (err) { console.error(err); }
    finally { setUploadingScript(false); e.target.value = ""; }
  };

  const uploadReference = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRef(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      await fetch(`${API}/api/agency/projects/${projectId}/script/reference`, {
        method: "POST", credentials: "include", body: formData
      });
      fetchReferences();
    } catch (err) { console.error(err); }
    finally { setUploadingRef(false); e.target.value = ""; }
  };

  const deleteReference = async (refId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/script/references/${refId}`, {
      method: "DELETE", credentials: "include"
    });
    fetchReferences();
  };

  const submitWrittenScript = async () => {
    if (!writerText.trim()) return;
    setSubmittingWriter(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/script/write`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ text: writerText, title: writerTitle })
      });
      setShowWriter(false);
      setWriterText("");
      setWriterTitle("");
      fetchScripts();
    } catch (err) { console.error(err); }
    finally { setSubmittingWriter(false); }
  };

  const lockScript = async (scriptId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/scripts/${scriptId}/lock`, { method: "PUT", credentials: "include" });
    fetchScripts();
  };

  const deleteScript = async (scriptId) => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/scripts/${scriptId}`, { method: "DELETE", credentials: "include" });
    if (!res.ok) { const err = await res.json(); alert(err.detail || "Delete failed"); return; }
    if (activeVersion === scriptId) setActiveVersion(null);
    fetchScripts();
  };

  const updateLine = async (scriptId, lineIdx, updates) => {
    const script = scripts.find(s => s.script_id === scriptId);
    if (!script) return;
    const lines = [...script.lines];
    lines[lineIdx] = { ...lines[lineIdx], ...updates };
    await fetch(`${API}/api/agency/projects/${projectId}/scripts/${scriptId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ lines })
    });
    fetchScripts();
    setEditingLine(null);
  };

  const activeScript = scripts.find(s => s.script_id === activeVersion);
  const compareScript = scripts.find(s => s.script_id === compareVersion);

  const sourceLabel = (s) => {
    if (s === "ai_generated") return "(AI)";
    if (s === "ai_enhanced") return "(Enhanced)";
    if (s === "uploaded") return "(File)";
    if (s === "manual") return "(Written)";
    return "";
  };

  return (
    <div className="space-y-4" data-testid="script-stage">
      {/* Reference Scripts */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h4 className="text-sm font-bold flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-[#F59E0B]" /> Reference Scripts
            </h4>
            <p className="text-[10px] text-[#555] mt-0.5">Upload reference scripts for AI Generate to use as style guidance</p>
          </div>
          <div>
            <input type="file" ref={refFileRef} className="hidden" accept=".pdf,.doc,.docx,.txt,.md" onChange={uploadReference} />
            <button onClick={() => refFileRef.current?.click()} disabled={uploadingRef} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="upload-reference-btn">
              {uploadingRef ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
              Upload Reference
            </button>
          </div>
        </div>
        {references.length > 0 ? (
          <div className="space-y-2">
            {references.map(ref => (
              <div key={ref.ref_id} className="bg-white rounded-lg border border-black/[0.06] group" data-testid={`script-ref-${ref.ref_id}`}>
                <div className="flex items-center gap-3 p-2.5 cursor-pointer" onClick={() => setExpandedRef(expandedRef === ref.ref_id ? null : ref.ref_id)}>
                  <FileText className="w-4 h-4 text-[#F59E0B] flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{ref.original_name}</p>
                    {expandedRef !== ref.ref_id && ref.extracted_text && <p className="text-[10px] text-[#555] truncate">{ref.extracted_text.slice(0, 80)}...</p>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {user?.user_id === ref.uploaded_by && (
                      <button onClick={(e) => { e.stopPropagation(); deleteReference(ref.ref_id); }} className="opacity-0 group-hover:opacity-100 text-[#141414b2] hover:text-[#E63946] transition-opacity" data-testid={`delete-ref-${ref.ref_id}`}>
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    {expandedRef === ref.ref_id ? <ChevronUp className="w-3.5 h-3.5 text-[#141414b2]" /> : <ChevronDown className="w-3.5 h-3.5 text-[#141414b2]" />}
                  </div>
                </div>
                {expandedRef === ref.ref_id && ref.extracted_text && (
                  <div className="px-3 pb-3 pt-0" data-testid={`ref-content-${ref.ref_id}`}>
                    <div className="bg-[#080810] rounded-lg p-3 border border-black/[0.06] max-h-60 overflow-y-auto">
                      <pre className="text-xs text-[#ccc] whitespace-pre-wrap font-mono leading-relaxed">{ref.extracted_text}</pre>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#555] text-center py-2">No references yet. AI Generate will use the brief as context.</p>
        )}
      </div>

      {/* Main Script Card */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold">Script</h3>
          <div className="flex items-center gap-2">
            <ResetStageButton projectId={projectId} stage="script" onReset={() => { setScripts([]); setActiveVersion(null); setReferences([]); onUpdate(); }} />
            {scripts.length >= 2 && (
              <button onClick={() => { setCompareMode(!compareMode); setCompareVersion(null); }}
                className={`text-xs px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition-colors ${compareMode ? "bg-[#10B981]/15 text-[#10B981]" : "btn-secondary"}`}
                data-testid="compare-btn">
                <ArrowLeftRight className="w-3 h-3" /> Compare
              </button>
            )}
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap gap-2 mb-4">
          <button onClick={generateScript} disabled={generating} className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="generate-script-btn">
            {generating ? <Loader className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            AI Generate{references.length > 0 ? ` (${references.length} ref)` : ""}
          </button>
          {activeScript && !activeScript.locked && (
            <button onClick={() => enhanceScript(activeScript.script_id)} disabled={enhancing} className="text-xs px-3 py-1.5 rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6] hover:bg-[#8B5CF6]/25 flex items-center gap-1.5" data-testid="enhance-script-btn">
              {enhancing ? <Loader className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
              AI Enhance
            </button>
          )}
          <button onClick={() => setShowWriter(!showWriter)} className={`text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${showWriter ? "bg-[#3B82F6]/15 text-[#3B82F6]" : "btn-secondary"}`} data-testid="write-script-btn">
            <PenLine className="w-3 h-3" /> Write Script
          </button>
          <div>
            <input type="file" ref={fileRef} className="hidden" accept=".pdf,.doc,.docx,.txt,.md" onChange={uploadScript} />
            <button onClick={() => fileRef.current?.click()} disabled={uploadingScript} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="upload-script-btn">
              {uploadingScript ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
              Upload File
            </button>
          </div>
        </div>

        {/* Writer Panel */}
        {showWriter && (
          <div className="bg-white rounded-xl p-4 border border-[#3B82F6]/20 mb-4 space-y-3" data-testid="script-writer">
            <input
              value={writerTitle}
              onChange={e => setWriterTitle(e.target.value)}
              className="input-field w-full text-sm"
              placeholder="Script title (optional)"
              data-testid="writer-title"
            />
            <textarea
              value={writerText}
              onChange={e => setWriterText(e.target.value)}
              className="input-field w-full text-sm h-40 resize-y font-mono"
              placeholder={"Write your script here...\nEach line becomes a script line.\n\nExample:\nHey, ever wonder what makes your skin glow?\nIntroducing Pure Organics — skincare that's actually real.\nNo chemicals. No filters. Just you."}
              data-testid="writer-text"
            />
            <div className="flex gap-2">
              <button onClick={submitWrittenScript} disabled={submittingWriter || !writerText.trim()} className="btn-primary text-xs px-4 py-1.5 flex items-center gap-1.5" data-testid="writer-submit">
                {submittingWriter ? <Loader className="w-3 h-3 animate-spin" /> : <PenLine className="w-3 h-3" />}
                Save as Script
              </button>
              <button onClick={() => { setShowWriter(false); setWriterText(""); setWriterTitle(""); }} className="text-xs text-[#141414b2] hover:text-[#141414] px-3 py-1.5">Cancel</button>
            </div>
          </div>
        )}

        {/* Version tabs — enhanced */}
        {scripts.length > 0 && (
          <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
            {scripts.map(s => {
              const isSelected = (compareMode ? compareVersion : activeVersion) === s.script_id || activeVersion === s.script_id;
              const created = s.created_at ? new Date(s.created_at) : null;
              const timeStr = created ? `${created.toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "";
              const creatorType = s.source === "ai_generated" ? "AI" : s.source === "ai_enhanced" ? "AI" : s.source === "uploaded" ? "File" : "Manual";
              return (
                <div key={s.script_id} className="flex items-center gap-0.5 group/tab">
                  <button
                    onClick={() => compareMode ? setCompareVersion(s.script_id) : setActiveVersion(s.script_id)}
                    className={`text-xs px-3 py-2 rounded-xl whitespace-nowrap transition-colors flex flex-col items-start gap-0.5 border ${
                      isSelected
                        ? "bg-[#141414] text-white border-[#141414]"
                        : "bg-white text-[#141414b2] border-black/[0.06] hover:bg-[#f2f1ee]"
                    }`}
                    data-testid={`version-tab-${s.script_id}`}
                  >
                    <div className="flex items-center gap-1.5">
                      {s.locked && <Lock className="w-3 h-3" />}
                      <span className="font-semibold">v{s.version}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${isSelected ? "bg-white/20" : "bg-black/[0.05]"}`}>{sourceLabel(s.source).replace(/[()]/g, "")}</span>
                    </div>
                    <div className={`text-[9px] ${isSelected ? "text-white/50" : "text-[#141414]/40"}`}>
                      {creatorType} · {timeStr}
                    </div>
                  </button>
                  {user?.user_id === s.created_by && !s.locked && (
                    <button onClick={() => deleteScript(s.script_id)} className="opacity-0 group-hover/tab:opacity-100 text-[#141414b2] hover:text-[#E63946] transition-all" data-testid={`delete-script-${s.script_id}`}>
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!activeScript ? (
          <div className="text-center py-12">
            <FileText className="w-12 h-12 text-[#141414b2] mx-auto mb-3" />
            <p className="text-[#141414b2] mb-1">No script yet</p>
            <p className="text-xs text-[#555]">AI Generate, write directly, or upload a file</p>
          </div>
        ) : compareMode && compareScript ? (
          <div className="grid grid-cols-2 gap-4" data-testid="compare-view">
            <ScriptPanel script={activeScript} label={`v${activeScript.version} ${sourceLabel(activeScript.source)}`} />
            <ScriptPanel script={compareScript} label={`v${compareScript.version} ${sourceLabel(compareScript.source)}`} />
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                {activeScript.title && <p className="text-sm font-medium">{activeScript.title}</p>}
                {activeScript.source_file && <p className="text-[10px] text-[#555] mt-0.5">Source: {activeScript.source_file}</p>}
              </div>
              <div className="flex items-center bg-black/[0.04] rounded-lg p-0.5" data-testid="script-view-toggle">
                <button onClick={() => setViewMode("read")} className={`text-xs px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${viewMode === "read" ? "bg-[#10B981] text-black font-medium" : "text-[#141414b2] hover:text-[#141414]"}`}>
                  <BookOpen className="w-3 h-3" /> Read
                </button>
                <button onClick={() => setViewMode("edit")} className={`text-xs px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${viewMode === "edit" ? "bg-[#10B981] text-black font-medium" : "text-[#141414b2] hover:text-[#141414]"}`}>
                  <List className="w-3 h-3" /> Edit Lines
                </button>
              </div>
            </div>

            {/* Lock / Enhance / Delete */}
            <div className="flex gap-2 mb-3">
              {!activeScript.locked ? (
                <button onClick={() => lockScript(activeScript.script_id)} className="flex-1 text-xs py-2 rounded-lg bg-[#10B981] text-white font-medium hover:bg-[#10B981]/80 flex items-center justify-center gap-1" data-testid="lock-script-btn">
                  <Lock className="w-3 h-3" /> Lock as Final Script
                </button>
              ) : (
                <div className="flex-1 text-xs py-2 rounded-lg bg-[#10B981]/15 text-[#10B981] font-medium text-center flex items-center justify-center gap-1">
                  <Lock className="w-3 h-3" /> Locked as Final
                </div>
              )}
              {user?.user_id === activeScript.created_by && !activeScript.locked && (
                <button onClick={() => deleteScript(activeScript.script_id)} className="text-xs py-2 px-3 rounded-lg bg-[#E63946]/10 text-[#E63946] hover:bg-[#E63946]/20 flex items-center gap-1" data-testid={`delete-script-${activeScript.script_id}`}>
                  <Trash2 className="w-3 h-3" /> Delete
                </button>
              )}
            </div>

            {/* READ MODE — full readable script */}
            {viewMode === "read" && (
              <div className="bg-white rounded-xl p-4 border border-black/[0.06] max-h-[500px] overflow-y-auto" data-testid="script-read-view">
                {activeScript.lines?.length > 0 && activeScript.lines.some(l => l.speaker || l.direction) ? (
                  <div className="space-y-4">
                    {activeScript.lines?.map((line, idx) => (
                      <div key={idx}>
                        {(line.scene && (idx === 0 || line.scene !== activeScript.lines[idx - 1]?.scene)) && (
                          <p className="text-[10px] font-bold text-[#F59E0B] uppercase tracking-widest mb-1.5 mt-1">
                            Scene {line.scene} {line.timing ? `(${line.timing}s)` : ""}
                          </p>
                        )}
                        {line.speaker && (
                          <p className="text-xs font-bold text-[#10B981] uppercase tracking-wide mb-0.5">
                            {line.speaker}
                          </p>
                        )}
                        <p className="text-sm text-[#E0E0E0] leading-relaxed">{line.dialogue}</p>
                        {line.direction && <p className="text-xs text-[#141414b2] italic mt-0.5">[{line.direction}]</p>}
                      </div>
                    ))}
                  </div>
                ) : activeScript.raw_text ? (
                  <pre className="text-sm text-[#E0E0E0] whitespace-pre-wrap font-sans leading-relaxed">{activeScript.raw_text}</pre>
                ) : (
                  <div className="space-y-3">
                    {activeScript.lines?.map((line, idx) => (
                      <p key={idx} className="text-sm text-[#E0E0E0] leading-relaxed">{line.dialogue}</p>
                    ))}
                  </div>
                )}
                {activeScript.notes && (
                  <div className="mt-4 pt-3 border-t border-black/[0.06]">
                    <p className="text-xs text-[#141414b2] font-medium mb-1">Production Notes</p>
                    <p className="text-xs text-[#ccc]">{activeScript.notes}</p>
                  </div>
                )}
              </div>
            )}

            {/* EDIT MODE — structured line cards */}
            {viewMode === "edit" && (
              <div className="space-y-1">
                {activeScript.lines?.map((line, idx) => (
                  <div key={idx} className="bg-white rounded-lg p-3 border border-black/[0.06]" data-testid={`script-line-${idx}`}>
                    {editingLine === idx ? (
                      <LineEditor line={line} onSave={(updates) => updateLine(activeScript.script_id, idx, updates)} onCancel={() => setEditingLine(null)} />
                    ) : (
                      <div className="flex gap-3">
                        <span className="text-xs text-[#10B981] font-bold bg-[#10B981]/15 w-6 h-6 rounded flex items-center justify-center flex-shrink-0 mt-0.5">
                          {line.scene || idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            {line.speaker && <span className="text-xs font-medium text-[#10B981] uppercase">{line.speaker}</span>}
                            {line.timing && <span className="text-xs text-[#555]">{line.timing}s</span>}
                          </div>
                          <p className="text-sm text-[#ccc]">{line.dialogue}</p>
                          {line.direction && <p className="text-xs text-[#141414b2] mt-1 italic">{line.direction}</p>}
                        </div>
                        {!activeScript.locked && (
                          <button onClick={() => setEditingLine(idx)} className="text-[#141414b2] hover:text-[#141414] flex-shrink-0">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {activeScript.notes && (
                  <div className="mt-3 p-3 bg-white rounded-lg border border-black/[0.06]">
                    <p className="text-xs text-[#141414b2] font-medium mb-1">Production Notes</p>
                    <p className="text-xs text-[#ccc]">{activeScript.notes}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ScriptPanel({ script, label }) {
  return (
    <div>
      <p className="text-xs font-bold text-[#10B981] mb-2">{label}</p>
      <div className="space-y-1">
        {script.lines?.map((line, idx) => (
          <div key={idx} className="bg-white rounded p-2 border border-black/[0.06]">
            <div className="flex items-center gap-1 mb-0.5">
              {line.speaker && <span className="text-xs font-medium text-[#10B981] uppercase">{line.speaker}</span>}
            </div>
            <p className="text-xs text-[#ccc]">{line.dialogue}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function LineEditor({ line, onSave, onCancel }) {
  const [form, setForm] = useState({ ...line });
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-[#141414b2]">Speaker</label>
          <input className="input-field w-full text-xs mt-0.5" value={form.speaker || ""} onChange={e => setForm({ ...form, speaker: e.target.value })} />
        </div>
        <div>
          <label className="text-xs text-[#141414b2]">Timing (s)</label>
          <input className="input-field w-full text-xs mt-0.5" value={form.timing || ""} onChange={e => setForm({ ...form, timing: e.target.value })} />
        </div>
      </div>
      <div>
        <label className="text-xs text-[#141414b2]">Dialogue</label>
        <textarea className="input-field w-full text-xs mt-0.5 h-16 resize-none" value={form.dialogue || ""} onChange={e => setForm({ ...form, dialogue: e.target.value })} />
      </div>
      <div>
        <label className="text-xs text-[#141414b2]">Direction</label>
        <input className="input-field w-full text-xs mt-0.5" value={form.direction || ""} onChange={e => setForm({ ...form, direction: e.target.value })} />
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={() => onSave(form)} className="btn-primary text-xs px-4 py-1.5">Save</button>
        <button onClick={onCancel} className="text-xs text-[#141414b2]">Cancel</button>
      </div>
    </div>
  );
}
