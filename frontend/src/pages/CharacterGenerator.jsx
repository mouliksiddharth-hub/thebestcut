import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Loader, Zap, Download, Check } from "lucide-react";
import { api } from "../App";

const ETHNICITIES = ["South Asian", "East Asian", "Caucasian", "African", "Latin American", "Middle Eastern", "Mixed"];
const AGES = ["18-22", "23-28", "29-35", "36-45", "46+"];
const GENDERS = ["Female", "Male", "Non-Binary"];
const STYLES = ["Studio Portrait", "Cinematic", "Lifestyle", "Fashion Editorial"];
const EXPRESSIONS = ["Confident", "Happy", "Serious", "Thoughtful", "Playful", "Neutral"];
const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"];
// Backend `FRAMING_MAP` keys (generator_routes.py:53) — keep these in sync with
// that dict. All 4 variations of a generation use the SAME framing with
// different seeds, so this is a single-select.
const FRAMINGS = [
  { val: "Headshot",  desc: "Head & shoulders, direct eye contact" },
  { val: "Studio",    desc: "Three-quarter, soft rim lighting" },
  { val: "Cinematic", desc: "Close-up, moody, shallow depth" },
  { val: "Lifestyle", desc: "Candid, natural daylight" },
];

export default function CharacterGenerator() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("realism");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    ethnicity: "South Asian", age: "25", gender: "Female",
    style: "Studio Portrait", expression: "Confident", aspect_ratio: "1:1",
    framing: "Headshot",
    brief: "",
  });

  const cost = tab === "realism" ? 200 : 300;

  const generate = async () => {
    setLoading(true); setError(""); setResult(null);
    try {
      const res = await api.post("/generators/character", { ...form, tab });
      setResult(res.data);
    } catch (e) {
      setError(e.response?.data?.detail || "Generation failed");
    } finally { setLoading(false); }
  };

  const Tile = ({ label, value, selected, onClick }) => (
    <button onClick={onClick}
      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${selected ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"}`}>
      {label || value}
    </button>
  );

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/dashboard")} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">Character Generator</h1>
            <p className="text-sm text-[#141414b2]">Create hyper-realistic brand characters</p>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f2f1ee] text-sm font-semibold">
            <Zap className="w-3.5 h-3.5 text-[#E63946]" /> {cost} credits
          </div>
        </div>
      </header>

      <main className="pt-24 pb-16 px-6 max-w-6xl mx-auto">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left — Parameters */}
          <div className="space-y-5">
            <div>
              <label className="text-sm font-semibold mb-2 block">Brief</label>
              <textarea value={form.brief} onChange={e => setForm(f => ({ ...f, brief: e.target.value }))}
                placeholder="Describe the character you need, e.g. 'A confident brand ambassador for a luxury skincare line...'"
                rows={3} className="input-field resize-none" data-testid="brief-input" />
            </div>

            {[
              { key: "ethnicity", label: "Ethnicity", options: ETHNICITIES },
              { key: "gender", label: "Gender", options: GENDERS },
              { key: "style", label: "Style", options: STYLES },
              { key: "expression", label: "Expression", options: EXPRESSIONS },
            ].map(({ key, label, options }) => (
              <div key={key}>
                <label className="text-sm font-semibold mb-2 block">{label}</label>
                <div className="flex flex-wrap gap-2">
                  {options.map(o => <Tile key={o} value={o} selected={form[key] === o} onClick={() => setForm(f => ({ ...f, [key]: o }))} />)}
                </div>
              </div>
            ))}

            <div>
              <label className="text-sm font-semibold mb-2 block">Age</label>
              <div className="flex flex-wrap gap-2">
                {AGES.map(a => <Tile key={a} value={a} selected={form.age === a} onClick={() => setForm(f => ({ ...f, age: a }))} />)}
              </div>
            </div>

            <div>
              <label className="text-sm font-semibold mb-2 block">Framing</label>
              <p className="text-xs text-[#141414]/40 mb-2">All 4 variations will use this framing — different seeds, same composition.</p>
              <div className="grid grid-cols-2 gap-2" data-testid="framing-grid">
                {FRAMINGS.map(f => (
                  <button key={f.val} onClick={() => setForm(prev => ({ ...prev, framing: f.val }))}
                    className={`px-3 py-2.5 rounded-lg text-left border transition-colors ${form.framing === f.val ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"}`}
                    data-testid={`framing-${f.val.toLowerCase()}`}>
                    <p className="font-semibold text-xs">{f.val}</p>
                    <p className={`text-[10px] mt-0.5 ${form.framing === f.val ? "text-white/60" : "text-[#141414]/40"}`}>{f.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-sm font-semibold mb-2 block">Aspect Ratio</label>
              <div className="flex flex-wrap gap-2">
                {ASPECT_RATIOS.map(a => <Tile key={a} value={a} selected={form.aspect_ratio === a} onClick={() => setForm(f => ({ ...f, aspect_ratio: a }))} />)}
              </div>
            </div>

            {error && <p className="text-sm text-[#E63946]" data-testid="error-msg">{error}</p>}

            <button onClick={generate} disabled={loading}
              className="btn-primary w-full py-4 flex items-center justify-center gap-2 disabled:opacity-50"
              data-testid="generate-btn">
              {loading ? <><Loader className="w-4 h-4 animate-spin" /> Generating 4 variations of the same character...</> : "Generate Character"}
            </button>
          </div>

          {/* Right — Output grid */}
          <div className="lg:col-span-2 space-y-6">
            {result ? (
              <div data-testid="char-output">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm font-semibold">{result.images.length} Variations Generated</p>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-[#141414b2]">Credits: {result.credits_used} used | {result.credits_remaining} left</span>
                    <button onClick={() => result.images.forEach((url, i) => { const a = document.createElement("a"); a.href = url; a.download = `character_v${i+1}.png`; a.target = "_blank"; a.click(); })}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141414] text-white text-xs font-medium hover:bg-[#2d2d2d]" data-testid="download-all-chars">
                      <Download className="w-3.5 h-3.5" /> Download All
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {result.images.map((url, i) => (
                    <div key={i} className="relative group rounded-xl overflow-hidden bg-[#f2f1ee] aspect-square">
                      <img src={url} alt={`Variation ${i + 1}`} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                        <a href={url} target="_blank" rel="noopener noreferrer"
                          className="opacity-0 group-hover:opacity-100 px-4 py-2 rounded-full bg-white/90 text-xs font-semibold text-[#141414] flex items-center gap-1.5 transition-opacity">
                          <Download className="w-3.5 h-3.5" /> Download
                        </a>
                      </div>
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/50 text-[10px] text-white font-medium">
                        Variation {i + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-[#f2f1ee] rounded-2xl p-12 text-center min-h-[500px] flex flex-col items-center justify-center">
                {loading ? (
                  <>
                    <Loader className="w-10 h-10 animate-spin text-[#E63946] mb-4" />
                    <p className="text-[#141414b2] text-sm">Generating 4 character variations...</p>
                    <p className="text-[#141414]/40 text-xs mt-1">Same prompt, 4 unique seeds — pick your favourite.</p>
                  </>
                ) : (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-[#141414]/5 flex items-center justify-center mb-4">
                      <span className="text-2xl">AI</span>
                    </div>
                    <p className="text-[#141414b2] text-sm">Configure your character and hit generate</p>
                  </>
                )}
              </div>
            )}

            {/* Model picker — portrait cards, below the preview, aesthetic.
                Realism vs Hyper Realistic are two distinct fal models with
                different credit costs, so make the choice feel like a
                deliberate aesthetic decision rather than a tab switch. */}
            <div data-testid="char-tabs">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold uppercase tracking-wider text-[#141414]/60">Model</p>
                <p className="text-xs text-[#141414]/40">Pick the look — same prompt, different render</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { id: "realism",   label: "Realism",        sub: "200 credits", desc: "Editorial · clean light",     sample: "/samples/char_realism.png" },
                  { id: "hyperreal", label: "Hyper Realistic", sub: "300 credits", desc: "Cinematic · skin detail × 2", sample: "/samples/char_hyperreal.png" },
                ].map(t => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => { setTab(t.id); setResult(null); }}
                      className={`group relative aspect-[3/4] rounded-2xl overflow-hidden border-2 transition-all duration-200 ${
                        active
                          ? "border-[#E63946] shadow-[0_8px_24px_-12px_rgba(230,57,70,0.5)] -translate-y-0.5"
                          : "border-black/[0.06] hover:border-black/20 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.15)]"
                      }`}
                      data-testid={`tab-${t.id}`}
                    >
                      <img src={t.sample} alt={t.label} className="absolute inset-0 w-full h-full object-cover" />
                      {/* gradient mask so the label is always readable */}
                      <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
                      {active && (
                        <div className="absolute top-3 right-3 w-7 h-7 rounded-full bg-[#E63946] flex items-center justify-center shadow-lg">
                          <Check className="w-4 h-4 text-white" strokeWidth={3} />
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 p-4 text-left">
                        <p className="font-bold text-white text-base leading-tight">{t.label}</p>
                        <p className="text-white/70 text-[11px] mt-0.5">{t.desc}</p>
                        <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 backdrop-blur-sm">
                          <Zap className="w-3 h-3 text-white" />
                          <span className="text-[11px] font-semibold text-white">{t.sub}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
