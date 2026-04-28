import { useState, useEffect, useRef } from "react";
import {
  Loader, Edit3, Trash2, FileText, Lock, Upload,
  PenLine, Wand2, Image, Undo2, Save, X
} from "lucide-react";
import ResetStageButton from "./ResetStageButton";

export default function CharacterStage({ projectId, project, onUpdate, user }) {
  const [guide, setGuide] = useState(null);
  const [characters, setCharacters] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [showWriter, setShowWriter] = useState(false);
  const [writerText, setWriterText] = useState("");
  const [submittingWriter, setSubmittingWriter] = useState(false);
  const [editingGuide, setEditingGuide] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [changeFeedback, setChangeFeedback] = useState({});
  const [showChangesForm, setShowChangesForm] = useState({});
  const imageRef = useRef(null);
  const docRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchGuide(); fetchCharacters(); }, [projectId]);

  const fetchGuide = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/character/guide`, { credentials: "include" });
    const data = await res.json();
    setGuide(data);
  };

  const fetchCharacters = async () => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/characters`, { credentials: "include" });
    setCharacters(await res.json());
  };

  // Write character guide
  const submitGuide = async () => {
    if (!writerText.trim()) return;
    setSubmittingWriter(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/character/guide/write`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ content: writerText })
      });
      setGuide(await res.json());
      setShowWriter(false);
      setWriterText("");
    } catch (err) { console.error(err); }
    finally { setSubmittingWriter(false); }
  };

  // Upload doc as guide
  const uploadDoc = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`${API}/api/agency/projects/${projectId}/character/guide/upload`, {
        method: "POST", credentials: "include", body: formData
      });
      setGuide(await res.json());
    } catch (err) { console.error(err); }
    finally { setUploadingDoc(false); e.target.value = ""; }
  };

  // AI Enhance guide
  const enhanceGuide = async () => {
    setEnhancing(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/character/guide/enhance`, {
        method: "POST", credentials: "include"
      });
      if (res.ok) setGuide(await res.json());
    } catch (err) { console.error(err); }
    finally { setEnhancing(false); }
  };

  // Edit guide directly
  const saveGuideEdit = async () => {
    setSavingEdit(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/character/guide/edit`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ content: editContent })
      });
      setGuide(await res.json());
      setEditingGuide(false);
    } catch (err) { console.error(err); }
    finally { setSavingEdit(false); }
  };

  // Image uploads
  const uploadImages = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        const uploadRes = await fetch(`${API}/api/agency/upload`, {
          method: "POST", credentials: "include", body: formData
        });
        const { url } = await uploadRes.json();
        await fetch(`${API}/api/agency/projects/${projectId}/characters`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ image_url: url, notes: "" })
        });
      }
      fetchCharacters();
    } catch (err) { console.error(err); }
    finally { setUploading(false); e.target.value = ""; }
  };

  const lockCharacter = async (charId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/characters/${charId}/lock`, { method: "PUT", credentials: "include" });
    fetchCharacters();
  };

  const deleteCharacter = async (charId) => {
    const res = await fetch(`${API}/api/agency/projects/${projectId}/characters/${charId}`, { method: "DELETE", credentials: "include" });
    if (!res.ok) { const err = await res.json(); alert(err.detail || "Delete failed"); return; }
    fetchCharacters();
  };

  const updateStatus = async (charId, status, tags = []) => {
    await fetch(`${API}/api/agency/projects/${projectId}/characters/${charId}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status, tags })
    });
    fetchCharacters();
  };

  const undoChanges = async (charId) => {
    await fetch(`${API}/api/agency/projects/${projectId}/characters/${charId}/undo-changes`, { method: "PUT", credentials: "include" });
    fetchCharacters();
  };

  const hasGuideContent = guide?.content?.trim();

  const statusColors = {
    pending: { bg: "#F59E0B20", text: "#F59E0B" },
    changes_requested: { bg: "#E6394620", text: "#E63946" },
    approved: { bg: "#10B98120", text: "#10B981" }
  };

  const tagOptions = ["Too perfect", "Needs realism", "Wrong ethnicity", "Change posture", "Reduce makeup", "Add imperfections"];

  return (
    <div className="space-y-4" data-testid="character-stage">
      {/* ===== CHARACTER DESCRIPTION GUIDE (top) ===== */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-1">
          <div>
            <h3 className="font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#8B5CF6]" /> Character Description
            </h3>
            <p className="text-[10px] text-[#555] mt-0.5">Reference guide for vendors — casting, wardrobe, and direction teams</p>
          </div>
          <ResetStageButton projectId={projectId} stage="character" onReset={() => { setGuide(null); setCharacters([]); onUpdate(); }} />
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2 mt-3 mb-4">
          {hasGuideContent && (
            <button onClick={enhanceGuide} disabled={enhancing} className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="enhance-guide-btn">
              {enhancing ? <Loader className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
              AI Enhance
            </button>
          )}
          <button onClick={() => { setShowWriter(!showWriter); if (!showWriter && hasGuideContent) setWriterText(guide.raw_text || guide.content); }} className={`text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${showWriter ? "bg-[#3B82F6]/15 text-[#3B82F6]" : "btn-secondary"}`} data-testid="write-guide-btn">
            <PenLine className="w-3 h-3" /> {hasGuideContent ? "Rewrite" : "Write Description"}
          </button>
          <div>
            <input type="file" ref={docRef} className="hidden" accept=".pdf,.doc,.docx,.txt,.md" onChange={uploadDoc} />
            <button onClick={() => docRef.current?.click()} disabled={uploadingDoc} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="upload-guide-btn">
              {uploadingDoc ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
              Upload Doc
            </button>
          </div>
        </div>

        {/* Writer panel */}
        {showWriter && (
          <div className="bg-white rounded-xl p-4 border border-[#3B82F6]/20 mb-4 space-y-3" data-testid="guide-writer">
            <p className="text-xs text-[#141414b2]">Describe the characters — names, roles, appearance, personality, wardrobe. AI will format it to industry standards.</p>
            <textarea
              value={writerText}
              onChange={e => setWriterText(e.target.value)}
              className="input-field w-full text-sm h-40 resize-y"
              placeholder={"E.g.:\nGirl, 25-28, modern Indian woman. Relatable, funny, slightly sarcastic.\nWears casual home clothes — oversized tee, shorts. Natural look, minimal makeup.\nScrolls phone on sofa, talks directly to camera."}
              data-testid="guide-writer-input"
            />
            <div className="flex gap-2">
              <button onClick={submitGuide} disabled={submittingWriter || !writerText.trim()} className="btn-primary text-xs px-4 py-1.5 flex items-center gap-1.5" data-testid="guide-writer-submit">
                {submittingWriter ? <Loader className="w-3 h-3 animate-spin" /> : <PenLine className="w-3 h-3" />}
                {submittingWriter ? "Formatting..." : "Save & Format"}
              </button>
              <button onClick={() => { setShowWriter(false); setWriterText(""); }} className="text-xs text-[#141414b2] hover:text-[#141414] px-3 py-1.5">Cancel</button>
            </div>
          </div>
        )}

        {/* Guide content display */}
        {hasGuideContent ? (
          <div>
            {editingGuide ? (
              <div className="space-y-3" data-testid="guide-edit-mode">
                <textarea
                  value={editContent}
                  onChange={e => setEditContent(e.target.value)}
                  className="input-field w-full text-sm h-64 resize-y font-mono"
                  data-testid="guide-edit-textarea"
                />
                <div className="flex gap-2">
                  <button onClick={saveGuideEdit} disabled={savingEdit} className="btn-primary text-xs px-4 py-1.5 flex items-center gap-1.5" data-testid="guide-save-edit">
                    {savingEdit ? <Loader className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    Save
                  </button>
                  <button onClick={() => setEditingGuide(false)} className="text-xs text-[#141414b2] hover:text-[#141414] px-3 py-1.5 flex items-center gap-1">
                    <X className="w-3 h-3" /> Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative group" data-testid="guide-content">
                <div className="bg-white rounded-xl p-4 border border-black/[0.06] max-h-[400px] overflow-y-auto">
                  <pre className="text-sm text-[#E0E0E0] whitespace-pre-wrap font-sans leading-relaxed">{guide.content}</pre>
                </div>
                {guide.source_file && <p className="text-[10px] text-[#555] mt-1.5">Source: {guide.source_file}</p>}
                <button
                  onClick={() => { setEditingGuide(true); setEditContent(guide.content); }}
                  className="absolute top-3 right-3 text-[#141414b2] hover:text-[#141414] bg-black/20 rounded-lg px-2 py-1 text-xs flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                  data-testid="guide-edit-btn"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
              </div>
            )}
          </div>
        ) : !showWriter && (
          <div className="text-center py-8 bg-white rounded-xl border border-dashed border-black/[0.06]">
            <FileText className="w-10 h-10 text-[#141414b2] mx-auto mb-2" />
            <p className="text-[#141414b2] text-sm mb-1">No character description yet</p>
            <p className="text-xs text-[#555]">Write a description or upload a document — AI will format it to industry standards</p>
          </div>
        )}
      </div>

      {/* ===== REFERENCE IMAGES (bottom) ===== */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-bold flex items-center gap-2">
              <Image className="w-4 h-4 text-[#F59E0B]" /> Reference Images
            </h3>
            <p className="text-[10px] text-[#555] mt-0.5">Upload character look references for casting and styling</p>
          </div>
          <div>
            <input type="file" ref={imageRef} className="hidden" accept="image/*" multiple onChange={uploadImages} />
            <button onClick={() => imageRef.current?.click()} disabled={uploading} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5" data-testid="upload-character-image-btn">
              {uploading ? <Loader className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
              Upload Images
            </button>
          </div>
        </div>

        {characters.length === 0 ? (
          <div className="text-center py-8 bg-white rounded-xl border border-dashed border-black/[0.06]">
            <Image className="w-10 h-10 text-[#141414b2] mx-auto mb-2" />
            <p className="text-[#141414b2] text-sm">No reference images yet</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {characters.map(char => {
              const colors = statusColors[char.status] || statusColors.pending;
              return (
                <div key={char.character_id} className={`rounded-lg bg-white border overflow-hidden group ${char.locked ? "border-[#10B981] ring-1 ring-[#10B981]/30" : "border-black/[0.06]"}`} data-testid={`character-${char.character_id}`}>
                  <div className="relative bg-[#f2f1ee]">
                    <img src={`${API}${char.image_url}`} alt={`v${char.version}`} className="w-full h-auto max-h-[500px] object-contain" />
                    <div className="absolute top-2 left-2 flex gap-1">
                      <span className="bg-black/70 text-white text-xs px-2 py-0.5 rounded-full font-bold">v{char.version}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: colors.bg, color: colors.text }}>
                        {char.status.replace("_", " ")}
                      </span>
                      {char.locked && (
                        <span className="bg-[#10B981] text-white text-xs px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                          <Lock className="w-3 h-3" /> Final
                        </span>
                      )}
                    </div>
                    {user?.user_id === char.created_by && !char.locked && (
                      <button onClick={() => deleteCharacter(char.character_id)} className="absolute top-2 right-2 w-7 h-7 bg-black/70 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[#E63946]/80 transition-all" data-testid={`delete-char-${char.character_id}`}>
                        <Trash2 className="w-3.5 h-3.5 text-white" />
                      </button>
                    )}
                  </div>
                  <div className="p-3 space-y-2">
                    {/* Tags */}
                    {(char.tags?.length > 0) && (
                      <div className="flex flex-wrap gap-1">
                        {char.tags.map(tag => (
                          <span key={tag} className="text-xs bg-[#E63946]/15 text-[#E63946] px-2 py-0.5 rounded-full">{tag}</span>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {tagOptions.map(tag => (
                        <button key={tag} onClick={() => {
                          const tags = char.tags?.includes(tag) ? char.tags.filter(t => t !== tag) : [...(char.tags || []), tag];
                          updateStatus(char.character_id, char.status, tags);
                        }} className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${char.tags?.includes(tag) ? "border-[#E63946] text-[#E63946]" : "border-black/[0.06] text-[#141414b2] hover:border-white/20"}`}>
                          {tag}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      {!char.locked ? (
                        <button onClick={() => lockCharacter(char.character_id)} className="flex-1 text-xs py-1.5 rounded bg-[#10B981] text-white font-medium hover:bg-[#10B981]/80" data-testid={`lock-char-${char.character_id}`}>
                          Lock as Final
                        </button>
                      ) : (
                        <div className="flex-1 text-xs py-1.5 rounded bg-[#10B981]/15 text-[#10B981] text-center font-medium">Locked</div>
                      )}
                      {char.status === "changes_requested" ? (
                        <button onClick={() => undoChanges(char.character_id)} className="flex-1 text-xs py-1.5 rounded bg-[#E63946]/15 text-[#E63946] hover:bg-[#E63946]/25 flex items-center justify-center gap-1" data-testid={`undo-changes-${char.character_id}`}>
                          <Undo2 className="w-3 h-3" /> Undo Request
                        </button>
                      ) : (
                        <button onClick={() => setShowChangesForm(prev => ({ ...prev, [char.character_id]: !prev[char.character_id] }))} className="flex-1 text-xs py-1.5 rounded bg-[#F59E0B]/15 text-[#F59E0B] hover:bg-[#F59E0B]/25" data-testid={`request-changes-${char.character_id}`}>
                          Request Changes
                        </button>
                      )}
                    </div>
                    {showChangesForm[char.character_id] && (
                      <div className="bg-[#F59E0B]/5 rounded-lg p-3 border border-[#F59E0B]/20 space-y-2">
                        <textarea value={changeFeedback[char.character_id] || ""} onChange={e => setChangeFeedback(prev => ({ ...prev, [char.character_id]: e.target.value }))} className="input-field w-full h-16 resize-none text-xs" placeholder="Describe changes needed..." />
                        <div className="flex gap-2">
                          <button onClick={async () => {
                            const fb = changeFeedback[char.character_id] || "";
                            await updateStatus(char.character_id, "changes_requested", char.tags);
                            if (fb.trim()) {
                              await fetch(`${API}/api/agency/projects/${projectId}/comments`, {
                                method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
                                body: JSON.stringify({ stage: "character", target_id: char.character_id, text: fb, mentions: [] })
                              });
                            }
                            setChangeFeedback(prev => ({ ...prev, [char.character_id]: "" }));
                            setShowChangesForm(prev => ({ ...prev, [char.character_id]: false }));
                          }} className="flex-1 text-xs py-1.5 rounded bg-[#F59E0B] text-black font-medium hover:bg-[#F59E0B]/80">Submit</button>
                          <button onClick={() => setShowChangesForm(prev => ({ ...prev, [char.character_id]: false }))} className="text-xs text-[#141414b2] px-3">Cancel</button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
