import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Loader, Zap, Download, Upload, X, ImageIcon } from "lucide-react";
import { api } from "../App";

const PANEL_OPTIONS = [
  { val: 3, label: "3 Panels", credits: 300 },
  { val: 5, label: "5 Panels", credits: 500 },
  { val: 8, label: "8 Panels", credits: 800 },
];
const STYLES = ["Cinematic", "Illustrated", "Minimalist", "Comic Book", "Documentary"];
const ASPECT_RATIOS = ["16:9", "1:1", "9:16", "4:3", "3:4"];

export default function StoryboardMaker() {
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [script, setScript] = useState("");
  const [refImage, setRefImage] = useState(null); // { file_url, preview }
  const [numPanels, setNumPanels] = useState(5);
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [style, setStyle] = useState("Cinematic");

  const cost = numPanels <= 3 ? 300 : numPanels <= 5 ? 500 : 800;

  const uploadRef = async (file) => {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post("/generators/storyboard/upload-reference", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const preview = URL.createObjectURL(file);
      setRefImage({ file_url: res.data.file_url, preview });
    } catch (e) {
      setError("Failed to upload reference image");
    } finally { setUploading(false); }
  };

  const generate = async () => {
    if (!script.trim()) { setError("Paste your script first"); return; }
    setLoading(true); setError(""); setResult(null);
    try {
      const res = await api.post("/generators/storyboard", {
        script,
        character_image_url: refImage?.file_url || "",
        num_panels: numPanels,
        aspect_ratio: aspectRatio,
        style,
      });
      setResult(res.data);
    } catch (e) {
      setError(e.response?.data?.detail || "Generation failed");
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/dashboard")} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">Storyboard Maker</h1>
            <p className="text-sm text-[#141414b2]">From script to visual storyboard</p>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f2f1ee] text-sm font-semibold">
            <Zap className="w-3.5 h-3.5 text-[#E63946]" /> {cost} credits
          </div>
        </div>
      </header>

      <main className="pt-24 pb-16 px-6 max-w-6xl mx-auto">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left — Input */}
          <div className="space-y-5">
            <div>
              <label className="text-sm font-semibold mb-2 block">Your Script</label>
              <textarea value={script} onChange={e => setScript(e.target.value)}
                placeholder="Paste your ad script here..." rows={6}
                className="input-field resize-none" data-testid="script-input" />
              <label className="mt-2 flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-black/[0.1] hover:border-black/[0.2] hover:bg-[#f2f1ee]/50 transition-colors cursor-pointer text-xs text-[#141414]/50">
                <Upload className="w-3.5 h-3.5" />
                <span>Or upload a script file (.txt)</span>
                <input type="file" accept=".txt,.doc,.docx" className="hidden" onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const text = await file.text();
                  setScript(text);
                }} data-testid="upload-script-file" />
              </label>
            </div>

            {/* Character Reference Image Upload */}
            <div>
              <label className="text-sm font-semibold mb-2 block">Character Reference Image</label>
              <p className="text-xs text-[#141414]/40 mb-2">Upload a character image for consistent appearance across all panels (uses Flux Kontext)</p>
              {refImage ? (
                <div className="relative rounded-xl overflow-hidden border border-black/[0.06]">
                  <img src={refImage.preview} alt="Reference" className="w-full h-40 object-cover" />
                  <button onClick={() => setRefImage(null)}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center hover:bg-black/80"
                    data-testid="remove-ref-btn">
                    <X className="w-4 h-4 text-white" />
                  </button>
                  <div className="absolute bottom-2 left-2 px-2 py-1 rounded-lg bg-black/50 text-[10px] text-white font-medium">
                    Reference loaded
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="w-full py-8 rounded-xl border-2 border-dashed border-black/[0.1] hover:border-black/[0.2] hover:bg-[#f2f1ee]/50 transition-colors flex flex-col items-center gap-2 text-[#141414b2]"
                  data-testid="upload-ref-btn"
                >
                  {uploading ? (
                    <Loader className="w-6 h-6 animate-spin text-[#E63946]" />
                  ) : (
                    <>
                      <ImageIcon className="w-8 h-8 text-[#141414]/20" />
                      <span className="text-sm font-medium">Drop or click to upload</span>
                      <span className="text-xs text-[#141414]/40">JPG, PNG, WebP</span>
                    </>
                  )}
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                onChange={e => e.target.files?.[0] && uploadRef(e.target.files[0])} />
            </div>

            <div>
              <label className="text-sm font-semibold mb-2 block">Number of Panels</label>
              <div className="flex gap-2">
                {PANEL_OPTIONS.map(p => (
                  <button key={p.val} onClick={() => setNumPanels(p.val)}
                    className={`flex-1 py-3 rounded-xl text-center text-sm font-medium border transition-colors ${numPanels === p.val ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.06] hover:bg-[#f2f1ee]"}`}
                    data-testid={`panels-${p.val}`}>
                    <p className="font-semibold">{p.label}</p>
                    <p className={`text-[10px] mt-0.5 ${numPanels === p.val ? "text-white/60" : "text-[#141414]/40"}`}>{p.credits} credits</p>
                  </button>
                ))}
              </div>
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

            {error && <p className="text-sm text-[#E63946]" data-testid="error-msg">{error}</p>}

            <button onClick={generate} disabled={loading}
              className="btn-primary w-full py-4 flex items-center justify-center gap-2 disabled:opacity-50"
              data-testid="generate-btn">
              {loading ? <><Loader className="w-4 h-4 animate-spin" /> Generating {numPanels} panels...</> : `Generate Storyboard`}
            </button>

            {refImage && (
              <p className="text-xs text-[#141414]/40 text-center">Using Flux Kontext for character-consistent panels</p>
            )}
          </div>

          {/* Right — Output */}
          <div className="lg:col-span-2">
            {result ? (
              <div data-testid="storyboard-output">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm font-semibold">{result.panels.length}-Panel Storyboard</p>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-[#141414b2]">Credits: {result.credits_used} used | {result.credits_remaining} left</span>
                    <button onClick={() => result.panels.filter(p => p.image_url).forEach((p, i) => { const a = document.createElement("a"); a.href = p.image_url; a.download = `storyboard_panel_${p.panel}.png`; a.target = "_blank"; a.click(); })}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141414] text-white text-xs font-medium hover:bg-[#2d2d2d]" data-testid="download-all-panels">
                      <Download className="w-3.5 h-3.5" /> Download All
                    </button>
                  </div>
                </div>
                <div className="space-y-4">
                  {result.panels.map((p, i) => (
                    <div key={i} className="bg-[#f2f1ee] rounded-xl overflow-hidden" data-testid={`panel-${i}`}>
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
                        <p className="text-xs font-bold text-[#E63946] mb-1">PANEL {p.panel}</p>
                        <p className="text-sm text-[#141414b2]">{p.prompt}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-[#f2f1ee] rounded-2xl p-12 text-center min-h-[500px] flex flex-col items-center justify-center">
                {loading ? (
                  <>
                    <Loader className="w-10 h-10 animate-spin text-[#E63946] mb-4" />
                    <p className="text-[#141414b2] text-sm">Generating {numPanels}-panel storyboard...</p>
                    <p className="text-[#141414]/40 text-xs mt-1">
                      {refImage ? "Using Flux Kontext for character consistency" : "AI is writing prompts & generating images"}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-[#141414]/5 flex items-center justify-center mb-4">
                      <span className="text-2xl">SB</span>
                    </div>
                    <p className="text-[#141414b2] text-sm">Paste your script and generate a visual storyboard</p>
                    <p className="text-[#141414]/40 text-xs mt-1">Upload a character image for consistent panels</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
