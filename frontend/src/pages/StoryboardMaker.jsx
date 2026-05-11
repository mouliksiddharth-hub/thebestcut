import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Loader, Zap, Download, Upload, X, ImageIcon, Sparkles, RefreshCw, Wand2, ChevronDown, BookmarkPlus, FolderOpen, Trash2 } from "lucide-react";
import { api } from "../App";

const STYLES = ["Cinematic", "Illustrated", "Minimalist", "Comic Book", "Documentary"];
const ASPECT_RATIOS = ["16:9", "1:1", "9:16", "4:3", "3:4"];
const PANEL_COUNTS = [3, 4, 5, 6, 7, 8, 9, 10];

export default function StoryboardMaker() {
  const navigate = useNavigate();
  const charRef = useRef(null);
  const sceneRef = useRef(null);
  const moodbaseRef = useRef(null);

  // Step state: 1 = configure & parse, 2 = review prompts, 3 = output
  const [step, setStep] = useState(1);

  // Inputs
  const [script, setScript] = useState("");
  const [characterImage, setCharacterImage] = useState(null);     // {file_url, preview}
  const [sceneImage, setSceneImage] = useState(null);             // {file_url, preview}
  const [numPanels, setNumPanels] = useState(5);
  const [autoPanels, setAutoPanels] = useState(false);            // 0 = let Gemini decide
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [style, setStyle] = useState("Cinematic");
  const [twoPass, setTwoPass] = useState(false);

  // Moodboard
  const [moodbase, setMoodbase] = useState(null);                 // {file_url, preview}
  const [moodPrompt, setMoodPrompt] = useState("");
  const [moodResult, setMoodResult] = useState(null);             // {moodboard_url}
  const [moodLoading, setMoodLoading] = useState(false);

  // Parse step
  const [parseLoading, setParseLoading] = useState(false);
  const [characterBible, setCharacterBible] = useState(null);
  const [reviewPanels, setReviewPanels] = useState([]);           // [{panel, beat, prompt}]

  // Generate step
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState(null);                     // {storyboard_id, panels, seed, ...}
  const [rerolling, setRerolling] = useState({});                 // {panelNumber: bool}

  const [uploading, setUploading] = useState({ char: false, scene: false, mood: false });
  const [error, setError] = useState("");

  // ─── Brand Kits ───
  // A "kit" snapshots a character ref + scene ref + style + aspect_ratio + seed
  // so the user can re-use the same look across many storyboards. Backed by
  // GET/POST/DELETE /generators/brand-kits in generator_routes.py.
  const [brandKits, setBrandKits] = useState([]);
  const [showKitPicker, setShowKitPicker] = useState(false);
  const [showKitNameDialog, setShowKitNameDialog] = useState(false);
  const [kitName, setKitName] = useState("");
  const [savingKit, setSavingKit] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const r = await api.get("/generators/brand-kits");
        setBrandKits(Array.isArray(r.data) ? r.data : []);
      } catch (_) { /* unauth or no kits — fine, leave empty */ }
    })();
  }, []);

  const applyKit = (kit) => {
    if (kit.character_image_url) setCharacterImage({ file_url: kit.character_image_url, preview: kit.character_image_url });
    if (kit.scene_image_url) setSceneImage({ file_url: kit.scene_image_url, preview: kit.scene_image_url });
    if (kit.style) setStyle(kit.style);
    if (kit.aspect_ratio) setAspectRatio(kit.aspect_ratio);
    setShowKitPicker(false);
  };

  const deleteKit = async (kit_id) => {
    if (!window.confirm("Delete this brand kit?")) return;
    try {
      await api.delete(`/generators/brand-kits/${kit_id}`);
      setBrandKits(ks => ks.filter(k => k.kit_id !== kit_id));
    } catch (e) {
      setError(e.response?.data?.detail || "Failed to delete kit");
    }
  };

  const saveAsKit = async () => {
    if (!kitName.trim()) { setError("Name required"); return; }
    setSavingKit(true);
    setError("");
    try {
      const payload = {
        name: kitName.trim(),
        character_image_url: characterImage?.file_url || null,
        scene_image_url: sceneImage?.file_url || null,
        style,
        aspect_ratio: aspectRatio,
        seed: result?.seed || null,
        character_bible: characterBible || null,
      };
      const r = await api.post("/generators/brand-kits", payload);
      setBrandKits(ks => [r.data, ...ks]);
      setShowKitNameDialog(false);
      setKitName("");
    } catch (e) {
      setError(e.response?.data?.detail || "Failed to save kit");
    } finally {
      setSavingKit(false);
    }
  };

  const generateCost = (autoPanels ? 5 : numPanels) * 100 * (twoPass ? 2 : 1);

  // ─── upload helpers ───
  const uploadImage = async (file, slot) => {
    setUploading(u => ({ ...u, [slot]: true }));
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post("/generators/storyboard/upload-reference", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const preview = URL.createObjectURL(file);
      const obj = { file_url: res.data.file_url, preview };
      if (slot === "char") setCharacterImage(obj);
      if (slot === "scene") setSceneImage(obj);
      if (slot === "mood") setMoodbase(obj);
    } catch (e) {
      setError("Upload failed");
    } finally {
      setUploading(u => ({ ...u, [slot]: false }));
    }
  };

  // ─── moodboard (async — start, then poll status until done) ───
  const generateMoodboard = async () => {
    if (!moodbase?.file_url) { setError("Upload a base image first"); return; }
    setMoodLoading(true); setError(""); setMoodResult(null);
    try {
      const start = await api.post("/generators/storyboard/moodboard", {
        base_image_url: moodbase.file_url,
        style_prompt: moodPrompt,
        preserve_label_text: true,
      });
      const job_id = start.data.job_id;
      const t0 = Date.now();
      // Poll every 4s, up to 4 minutes
      while (Date.now() - t0 < 240_000) {
        await new Promise(r => setTimeout(r, 4000));
        const s = await api.get(`/generators/storyboard/moodboard/${job_id}`);
        if (s.data.status === "done") {
          setMoodResult({ moodboard_url: s.data.moodboard_url, credits_used: start.data.credits_used });
          return;
        }
        if (s.data.status === "failed") {
          setError(s.data.error || "Moodboard failed");
          return;
        }
      }
      setError("Moodboard timed out (>4 min). Please try again.");
    } catch (e) {
      setError(e.response?.data?.detail || "Moodboard failed");
    } finally { setMoodLoading(false); }
  };

  // ─── parse ───
  const parse = async () => {
    if (!script.trim()) { setError("Paste your script first"); return; }
    setParseLoading(true); setError("");
    try {
      const res = await api.post("/generators/storyboard/parse", {
        script,
        num_panels: autoPanels ? 0 : numPanels,
        has_character_image: !!characterImage?.file_url,
        has_scene_image: !!sceneImage?.file_url,
        style,
      });
      setCharacterBible(res.data.character_bible || {});
      setReviewPanels(res.data.panels || []);
      setNumPanels(res.data.num_panels);
      setStep(2);
    } catch (e) {
      setError(e.response?.data?.detail || "Parse failed");
    } finally { setParseLoading(false); }
  };

  // ─── generate ───
  const generate = async () => {
    setGenerating(true); setError("");
    try {
      const res = await api.post("/generators/storyboard/generate-from-prompts", {
        panels: reviewPanels.map(p => ({ panel: p.panel, prompt: p.prompt, beat: p.beat || "" })),
        character_bible: characterBible || undefined,
        character_image_url: characterImage?.file_url || "",
        scene_image_url: sceneImage?.file_url || "",
        aspect_ratio: aspectRatio,
        style,
        two_pass: twoPass,
      });
      setResult(res.data);
      setStep(3);
    } catch (e) {
      setError(e.response?.data?.detail || "Generation failed");
    } finally { setGenerating(false); }
  };

  // ─── reroll a single panel ───
  const reroll = async (panel) => {
    setRerolling(r => ({ ...r, [panel.panel]: true })); setError("");
    try {
      const res = await api.post("/generators/storyboard/reroll-panel", {
        storyboard_id: result?.storyboard_id,
        panel_number: panel.panel,
        prompt: panel.prompt,
        character_bible: characterBible || undefined,
        character_image_url: characterImage?.file_url || "",
        scene_image_url: sceneImage?.file_url || "",
        aspect_ratio: aspectRatio,
        style,
      });
      setResult(prev => ({
        ...prev,
        panels: prev.panels.map(p => p.panel === panel.panel
          ? { ...p, image_url: res.data.image_url, seed: res.data.seed }
          : p),
        credits_remaining: res.data.credits_remaining,
      }));
    } catch (e) {
      setError(e.response?.data?.detail || `Reroll panel ${panel.panel} failed`);
    } finally {
      setRerolling(r => ({ ...r, [panel.panel]: false }));
    }
  };

  // ─── reset to step 1 ───
  const startOver = () => {
    setStep(1); setResult(null); setReviewPanels([]); setCharacterBible(null);
  };

  // ─── shared UI bits ───
  const ImageDrop = ({ slot, label, sub, image, onPick, onClear, refEl }) => (
    <div>
      <label className="text-sm font-semibold mb-2 block">{label}</label>
      {sub && <p className="text-xs text-[#141414]/40 mb-2">{sub}</p>}
      {image ? (
        <div className="relative rounded-xl overflow-hidden border border-black/[0.06]">
          <img src={image.preview} alt="ref" className="w-full h-40 object-cover" />
          <button onClick={onClear}
            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center hover:bg-black/80"
            data-testid={`remove-${slot}-btn`}>
            <X className="w-4 h-4 text-white" />
          </button>
        </div>
      ) : (
        <button onClick={() => refEl.current?.click()} disabled={uploading[slot]}
          className="w-full py-7 rounded-xl border-2 border-dashed border-black/[0.1] hover:border-black/[0.2] hover:bg-[#f2f1ee]/50 transition-colors flex flex-col items-center gap-1.5 text-[#141414b2]"
          data-testid={`upload-${slot}-btn`}>
          {uploading[slot]
            ? <Loader className="w-5 h-5 animate-spin text-[#E63946]" />
            : <>
                <ImageIcon className="w-7 h-7 text-[#141414]/20" />
                <span className="text-xs font-medium">Drop or click to upload</span>
                <span className="text-[10px] text-[#141414]/40">JPG / PNG / WebP</span>
              </>}
        </button>
      )}
      <input ref={refEl} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={e => e.target.files?.[0] && onPick(e.target.files[0])} />
    </div>
  );

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => step === 1 ? navigate("/dashboard") : startOver()}
            className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">Storyboard Maker</h1>
            <p className="text-sm text-[#141414b2]">
              {step === 1 && "Step 1 — Configure & parse script into panels"}
              {step === 2 && `Step 2 — Review ${reviewPanels.length} prompts before generation`}
              {step === 3 && "Step 3 — Your storyboard"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f2f1ee] text-sm font-semibold">
            <Zap className="w-3.5 h-3.5 text-[#E63946]" />
            {step === 2 ? `${generateCost} credits to generate` : step === 1 ? "Free to parse" : `${result?.credits_used || 0} used`}
          </div>
        </div>
      </header>

      <main className="pt-24 pb-16 px-6 max-w-6xl mx-auto">

        {/* ───────── STEP 1 — Configure ───────── */}
        {step === 1 && (
          <div className="grid lg:grid-cols-3 gap-8" data-testid="step-configure">
            <div className="lg:col-span-2 space-y-6">

              {/* Brand Kits picker */}
              {brandKits.length > 0 && (
                <div className="rounded-2xl border border-black/[0.08] p-4 bg-[#fbfaf7]" data-testid="brand-kits-bar">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-[#E63946]" />
                      <p className="text-sm font-semibold">Brand Kits</p>
                      <span className="text-[11px] text-[#141414]/50">{brandKits.length} saved</span>
                    </div>
                    <button onClick={() => setShowKitPicker(s => !s)}
                      className="text-xs font-semibold underline text-[#E63946]" data-testid="toggle-kit-picker">
                      {showKitPicker ? "Hide" : "Browse →"}
                    </button>
                  </div>
                  {showKitPicker && (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
                      {brandKits.map(k => (
                        <div key={k.kit_id} className="relative rounded-xl border border-black/[0.06] bg-white p-3 group" data-testid={`kit-${k.kit_id}`}>
                          <button onClick={() => applyKit(k)} className="w-full text-left">
                            {k.character_image_url ? (
                              <img src={k.character_image_url} alt="" className="w-full h-20 object-cover rounded-lg mb-2" />
                            ) : (
                              <div className="w-full h-20 rounded-lg bg-[#f2f1ee] mb-2 flex items-center justify-center text-[#141414]/30 text-xs">No char ref</div>
                            )}
                            <p className="text-sm font-semibold truncate">{k.name}</p>
                            <p className="text-[10px] text-[#141414]/50 truncate">{k.style} · {k.aspect_ratio}{k.seed ? ` · seed ${String(k.seed).slice(0,6)}…` : ""}</p>
                          </button>
                          <button onClick={() => deleteKit(k.kit_id)}
                            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/40 text-white opacity-0 group-hover:opacity-100 hover:bg-black/70 flex items-center justify-center transition-opacity"
                            data-testid={`kit-delete-${k.kit_id}`}>
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Script */}
              <div>
                <label className="text-sm font-semibold mb-2 block">Your Script</label>
                <textarea value={script} onChange={e => setScript(e.target.value)}
                  placeholder="Paste your ad script here..." rows={7}
                  className="input-field resize-none" data-testid="script-input" />
                <label className="mt-2 flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-black/[0.1] hover:border-black/[0.2] hover:bg-[#f2f1ee]/50 transition-colors cursor-pointer text-xs text-[#141414]/50 w-fit">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Or upload a script file (.txt / .doc / .docx)</span>
                  <input type="file" accept=".txt,.doc,.docx" className="hidden" onChange={async (e) => {
                    const file = e.target.files?.[0]; if (!file) return;
                    const text = await file.text(); setScript(text);
                  }} data-testid="upload-script-file" />
                </label>
              </div>

              {/* Reference uploads */}
              <div className="grid sm:grid-cols-2 gap-4">
                <ImageDrop slot="char" refEl={charRef}
                  label="Character Reference"
                  sub="Locks face/identity across panels (Flux Kontext)."
                  image={characterImage}
                  onPick={(f) => uploadImage(f, "char")}
                  onClear={() => setCharacterImage(null)} />

                <ImageDrop slot="scene" refEl={sceneRef}
                  label="Scene / Environment Reference"
                  sub="Optional — locks the location across panels."
                  image={sceneImage}
                  onPick={(f) => uploadImage(f, "scene")}
                  onClear={() => setSceneImage(null)} />
              </div>

              {/* Moodboard helper */}
              <div className="rounded-2xl border border-black/[0.08] p-5 bg-[#fbfaf7]" data-testid="moodboard-section">
                <div className="flex items-center gap-2 mb-1">
                  <Wand2 className="w-4 h-4 text-[#E63946]" />
                  <p className="text-sm font-semibold">Optional: build a moodboard from your product</p>
                  <span className="ml-auto text-[11px] text-[#141414]/40">100 credits</span>
                </div>
                <p className="text-xs text-[#141414]/50 mb-3">
                  Upload a base product image — we'll generate a brand-aesthetic moodboard with <b>label text preserved exactly</b> using GPT&nbsp;Image&nbsp;2 Edit.
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <ImageDrop slot="mood" refEl={moodbaseRef}
                    label="Product Base Image"
                    image={moodbase}
                    onPick={(f) => uploadImage(f, "mood")}
                    onClear={() => { setMoodbase(null); setMoodResult(null); }} />
                  <div className="flex flex-col">
                    <label className="text-sm font-semibold mb-2 block">Vibe / Direction</label>
                    <textarea value={moodPrompt} onChange={e => setMoodPrompt(e.target.value)}
                      rows={3} className="input-field resize-none flex-1"
                      placeholder="e.g. luxury skincare, warm beige tones, magazine editorial"
                      data-testid="mood-prompt" />
                    <button onClick={generateMoodboard} disabled={moodLoading || !moodbase}
                      className="mt-2 px-4 py-2 rounded-lg bg-[#141414] text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      data-testid="moodboard-go">
                      {moodLoading
                        ? <><Loader className="w-3.5 h-3.5 animate-spin" /> Generating moodboard...</>
                        : <><Sparkles className="w-3.5 h-3.5" /> Generate moodboard</>}
                    </button>
                  </div>
                </div>
                {moodResult?.moodboard_url && (
                  <div className="mt-3" data-testid="moodboard-output">
                    <p className="text-xs text-[#141414]/50 mb-2">Moodboard ({moodResult.credits_used} credits used)</p>
                    <img src={moodResult.moodboard_url} alt="moodboard" className="w-full max-h-72 object-contain rounded-xl border border-black/[0.06]" />
                    <button onClick={() => { setSceneImage({ file_url: moodResult.moodboard_url, preview: moodResult.moodboard_url }); }}
                      className="mt-2 text-xs underline text-[#E63946] font-medium" data-testid="use-moodboard-as-scene">
                      Use this moodboard as my scene reference →
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Right rail — settings */}
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-semibold">Number of Panels</label>
                  <label className="text-[11px] text-[#141414]/50 flex items-center gap-1">
                    <input type="checkbox" checked={autoPanels}
                      onChange={(e) => setAutoPanels(e.target.checked)}
                      data-testid="auto-panels" />
                    Auto-detect from script
                  </label>
                </div>
                {!autoPanels && (
                  <div className="grid grid-cols-4 gap-2" data-testid="panel-count-grid">
                    {PANEL_COUNTS.map(n => (
                      <button key={n} onClick={() => setNumPanels(n)}
                        className={`py-2.5 rounded-lg text-sm font-semibold border transition-colors ${numPanels === n ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"}`}
                        data-testid={`panels-${n}`}>
                        {n}
                      </button>
                    ))}
                  </div>
                )}
                {autoPanels && (
                  <p className="text-xs text-[#141414]/50">Gemini will pick 3–10 panels based on script beats.</p>
                )}
                <p className="text-[11px] text-[#141414]/40 mt-2">100 credits per panel · {autoPanels ? "auto" : numPanels} × 100 = {(autoPanels ? 5 : numPanels) * 100} cr (estimate)</p>
              </div>

              <div>
                <label className="text-sm font-semibold mb-2 block">Aspect Ratio</label>
                <div className="flex flex-wrap gap-2">
                  {ASPECT_RATIOS.map(a => (
                    <button key={a} onClick={() => setAspectRatio(a)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${aspectRatio === a ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"}`}>
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-sm font-semibold mb-2 block">Style</label>
                <div className="flex flex-wrap gap-2">
                  {STYLES.map(s => (
                    <button key={s} onClick={() => setStyle(s)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${style === s ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"}`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-black/[0.06] p-3 bg-[#fbfaf7]">
                <label className="text-xs font-semibold flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={twoPass} onChange={e => setTwoPass(e.target.checked)} data-testid="two-pass" />
                  Two-pass refinement
                </label>
                <p className="text-[11px] text-[#141414]/50 mt-1">After the first pass, re-render every panel anchored to panel #1's lighting & color grade. <b>Costs 2×</b>.</p>
              </div>

              {error && <p className="text-sm text-[#E63946]" data-testid="error-msg">{error}</p>}

              <button onClick={parse} disabled={parseLoading}
                className="btn-primary w-full py-4 flex items-center justify-center gap-2 disabled:opacity-50"
                data-testid="parse-btn">
                {parseLoading
                  ? <><Loader className="w-4 h-4 animate-spin" /> Parsing script...</>
                  : <>Parse script → review prompts <ChevronDown className="w-4 h-4 -rotate-90" /></>}
              </button>
              <p className="text-xs text-[#141414]/40 text-center -mt-1">Free · you'll review and approve each prompt before paying for image generation.</p>
            </div>
          </div>
        )}

        {/* ───────── STEP 2 — Review ───────── */}
        {step === 2 && (
          <div className="space-y-6" data-testid="step-review">
            {characterBible && (
              <div className="rounded-2xl border border-black/[0.08] p-5 bg-[#fbfaf7]" data-testid="character-bible">
                <p className="text-xs font-bold text-[#E63946] mb-2">CHARACTER BIBLE — locked into every panel</p>
                <div className="grid sm:grid-cols-2 gap-3 text-sm">
                  {[
                    ["Outfit", "outfit"],
                    ["Hair", "hair"],
                    ["Accessories", "accessories"],
                    ["Makeup / Grooming", "makeup_or_grooming"],
                    ["Recurring Prop", "props_held"],
                  ].map(([label, key]) => (
                    <div key={key}>
                      <p className="text-[10px] uppercase tracking-wide text-[#141414]/40">{label}</p>
                      <input type="text" value={characterBible[key] || ""}
                        onChange={e => setCharacterBible({ ...characterBible, [key]: e.target.value })}
                        className="w-full bg-transparent border-b border-black/[0.08] py-1 text-sm focus:outline-none focus:border-[#E63946]"
                        data-testid={`bible-${key}`} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <p className="text-sm font-semibold">Per-panel prompts ({reviewPanels.length})</p>
              {reviewPanels.map((p, i) => (
                <div key={i} className="rounded-xl border border-black/[0.08] p-4" data-testid={`review-panel-${p.panel}`}>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-bold text-[#E63946]">PANEL {p.panel}</p>
                    {p.beat && <p className="text-[11px] text-[#141414]/50 italic">"{p.beat}"</p>}
                  </div>
                  <textarea value={p.prompt}
                    onChange={e => setReviewPanels(prev => prev.map(x => x.panel === p.panel ? { ...x, prompt: e.target.value } : x))}
                    rows={3} className="input-field resize-none text-sm" data-testid={`review-prompt-${p.panel}`} />
                </div>
              ))}
            </div>

            {error && <p className="text-sm text-[#E63946]">{error}</p>}

            <div className="sticky bottom-4 flex gap-3">
              <button onClick={() => setStep(1)}
                className="px-5 py-3 rounded-xl bg-white border border-black/[0.08] text-sm font-semibold hover:bg-[#f2f1ee]"
                data-testid="back-to-configure">
                ← Back to configure
              </button>
              <button onClick={generate} disabled={generating}
                className="btn-primary flex-1 py-3.5 flex items-center justify-center gap-2 disabled:opacity-50"
                data-testid="generate-btn">
                {generating
                  ? <><Loader className="w-4 h-4 animate-spin" /> Generating {reviewPanels.length} panels{twoPass ? " (two-pass)" : ""}...</>
                  : <>Generate storyboard · {generateCost} credits</>}
              </button>
            </div>
          </div>
        )}

        {/* ───────── STEP 3 — Output ───────── */}
        {step === 3 && result && (
          <div className="space-y-6" data-testid="step-output">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{result.panels.length}-Panel Storyboard</p>
                <p className="text-xs text-[#141414]/50">Seed: {result.seed} · {result.two_pass ? "Two-pass" : "Single-pass"}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-[#141414b2]">Credits: {result.credits_used} used | {result.credits_remaining} left</span>
                <button onClick={() => setShowKitNameDialog(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-black/[0.08] text-xs font-medium hover:bg-[#fbfaf7]"
                  data-testid="save-as-brand-kit">
                  <BookmarkPlus className="w-3.5 h-3.5" /> Save as Brand Kit
                </button>
                <button onClick={() => result.panels.filter(p => p.image_url).forEach(p => { const a = document.createElement("a"); a.href = p.image_url; a.download = `storyboard_panel_${p.panel}.jpg`; a.target = "_blank"; a.click(); })}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141414] text-white text-xs font-medium hover:bg-[#2d2d2d]" data-testid="download-all-panels">
                  <Download className="w-3.5 h-3.5" /> Download All
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {result.panels.map((p) => (
                <div key={p.panel} className="bg-[#f2f1ee] rounded-xl overflow-hidden" data-testid={`output-panel-${p.panel}`}>
                  {p.image_url ? (
                    <div className="relative group">
                      <img src={p.image_url} alt={`Panel ${p.panel}`} className="w-full aspect-video object-cover" />
                      <a href={p.image_url} target="_blank" rel="noopener noreferrer"
                        className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 px-3 py-1.5 rounded-lg bg-white/90 text-xs font-medium flex items-center gap-1 transition-opacity">
                        <Download className="w-3 h-3" /> Download
                      </a>
                    </div>
                  ) : (
                    <div className="w-full aspect-video bg-[#eae9e5] flex items-center justify-center text-[#141414]/30 text-sm">
                      {p.error ? `Error: ${p.error}` : "Failed to generate"}
                    </div>
                  )}
                  <div className="p-4">
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-xs font-bold text-[#E63946]">PANEL {p.panel}</p>
                      <button onClick={() => reroll(p)} disabled={rerolling[p.panel]}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-black/[0.08] text-[11px] font-semibold hover:bg-[#fbfaf7] disabled:opacity-50"
                        data-testid={`reroll-${p.panel}`}>
                        {rerolling[p.panel]
                          ? <><Loader className="w-3 h-3 animate-spin" /> Rerolling...</>
                          : <><RefreshCw className="w-3 h-3" /> Reroll · 100cr</>}
                      </button>
                    </div>
                    <p className="text-sm text-[#141414b2]">{p.prompt}</p>
                  </div>
                </div>
              ))}
            </div>

            {error && <p className="text-sm text-[#E63946]">{error}</p>}

            <div className="flex justify-center pt-4">
              <button onClick={startOver}
                className="px-5 py-2.5 rounded-xl bg-white border border-black/[0.08] text-sm font-semibold hover:bg-[#f2f1ee]"
                data-testid="start-over">
                Start a new storyboard
              </button>
            </div>
          </div>
        )}

        {/* Save-as-Brand-Kit dialog */}
        {showKitNameDialog && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-6" onClick={() => setShowKitNameDialog(false)}>
            <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()} data-testid="kit-name-dialog">
              <p className="text-lg font-bold mb-1">Save as Brand Kit</p>
              <p className="text-xs text-[#141414]/50 mb-4">
                Stores the Character Bible, character & scene refs, seed {result?.seed}, style and aspect ratio. Reuse on the next storyboard for consistent branding.
              </p>
              <input type="text" value={kitName} onChange={e => setKitName(e.target.value)} autoFocus
                placeholder="e.g. Acme Skincare — Q3"
                className="input-field mb-4" data-testid="kit-name-input" />
              {error && <p className="text-sm text-[#E63946] mb-2">{error}</p>}
              <div className="flex gap-2 justify-end">
                <button onClick={() => { setShowKitNameDialog(false); setKitName(""); setError(""); }}
                  className="px-4 py-2 rounded-lg bg-white border border-black/[0.08] text-sm font-medium hover:bg-[#f2f1ee]">Cancel</button>
                <button onClick={saveAsKit} disabled={savingKit}
                  className="px-4 py-2 rounded-lg bg-[#141414] text-white text-sm font-semibold hover:bg-[#2d2d2d] disabled:opacity-50 flex items-center gap-1.5"
                  data-testid="kit-name-save">
                  {savingKit ? <><Loader className="w-3.5 h-3.5 animate-spin" /> Saving…</> : <><BookmarkPlus className="w-3.5 h-3.5" /> Save</>}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
