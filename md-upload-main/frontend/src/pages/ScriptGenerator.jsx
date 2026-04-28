import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Sparkles, Loader, Zap, Copy, Check, Download } from "lucide-react";
import { api } from "../App";

const PLATFORMS = ["Instagram Reels", "TikTok", "YouTube Shorts", "Facebook Ads", "LinkedIn"];
const TONES = ["Confident", "Friendly", "Urgent", "Luxury", "Playful", "Educational"];
const LANGUAGES = ["English", "Hindi", "Spanish", "French", "Arabic", "Portuguese"];
const HOOKS = ["Question", "Bold Statement", "Statistic", "Story", "Pain Point", "Curiosity Gap"];
const DURATIONS = ["15s", "30s", "45s", "60s", "90s"];

export default function ScriptGenerator() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("ai_script");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    platform: "Instagram Reels", tone: "Confident", language: "English",
    hook_style: "Question", duration: "30s", viral_formula: false, product_description: "",
  });

  const cost = tab === "ai_script" ? 50 : tab === "ai_enhanced_script" ? 100 : 1999;

  const generate = async () => {
    if (!form.product_description.trim()) { setError("Describe your product or service"); return; }
    setLoading(true); setError(""); setResult(null);
    try {
      const res = await api.post("/generators/script", { ...form, tab });
      setResult(res.data);
    } catch (e) {
      setError(e.response?.data?.detail || "Generation failed");
    } finally { setLoading(false); }
  };

  const copyScript = () => {
    navigator.clipboard.writeText(result?.script || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadScript = () => {
    const blob = new Blob([result?.script || ""], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `script_${form.platform.replace(/\s/g, "_")}_${form.duration}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/dashboard")} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">Script Generator</h1>
            <p className="text-sm text-[#141414b2]">AI-powered ad scripts in seconds</p>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f2f1ee] text-sm font-semibold">
            <Zap className="w-3.5 h-3.5 text-[#E63946]" /> {cost} credits
          </div>
        </div>
      </header>

      <main className="pt-24 pb-16 px-6 max-w-5xl mx-auto">
        {/* Tabs */}
        <div className="flex gap-2 mb-8" data-testid="script-tabs">
          {[
            { id: "ai_script", label: "AI Script", sub: "50 credits" },
            { id: "ai_enhanced_script", label: "AI Enhanced", sub: "100 credits" },
            { id: "human_writer", label: "Human Writer", sub: "INR 1,999" },
          ].map(t => (
            <button key={t.id} onClick={() => { setTab(t.id); setResult(null); }}
              className={`flex-1 py-4 rounded-xl text-center transition-all border ${tab === t.id ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.06] hover:bg-[#f2f1ee]"}`}
              data-testid={`tab-${t.id}`}>
              <p className="font-semibold text-sm">{t.label}</p>
              <p className={`text-xs mt-0.5 ${tab === t.id ? "text-white/60" : "text-[#141414]/40"}`}>{t.sub}</p>
            </button>
          ))}
        </div>

        {tab === "human_writer" ? (
          <div className="bg-[#f2f1ee] rounded-2xl p-8 text-center">
            <h2 className="text-2xl font-bold mb-2">Human Writer</h2>
            <p className="text-[#141414b2] mb-6">Get a professionally written script by our expert copywriters. Delivered within 48 hours.</p>
            <p className="text-4xl font-black mb-6">INR 1,999</p>
            <button className="btn-primary px-8 py-3" data-testid="human-writer-btn">Coming Soon</button>
          </div>
        ) : (
          <div className="grid lg:grid-cols-5 gap-6">
            {/* Left — Parameters */}
            <div className="lg:col-span-2 space-y-5">
              <div>
                <label className="text-sm font-semibold mb-2 block">Product / Service</label>
                <textarea value={form.product_description} onChange={e => setForm(f => ({ ...f, product_description: e.target.value }))}
                  placeholder="Describe what you're advertising..." rows={3}
                  className="input-field resize-none" data-testid="product-input" />
              </div>

              {[
                { key: "platform", label: "Platform", options: PLATFORMS },
                { key: "tone", label: "Tone", options: TONES },
                { key: "language", label: "Language", options: LANGUAGES },
                { key: "duration", label: "Duration", options: DURATIONS },
                { key: "hook_style", label: "Hook Style", options: HOOKS },
              ].map(({ key, label, options }) => (
                <div key={key}>
                  <label className="text-sm font-semibold mb-2 block">{label}</label>
                  <div className="flex flex-wrap gap-2">
                    {options.map(o => (
                      <button key={o} onClick={() => setForm(f => ({ ...f, [key]: o }))}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${form[key] === o ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"}`}>
                        {o}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between p-4 rounded-xl bg-[#f2f1ee]">
                <div>
                  <p className="text-sm font-semibold">Viral Formula</p>
                  <p className="text-xs text-[#141414b2]">Pattern interrupts & emotional triggers</p>
                </div>
                <button onClick={() => setForm(f => ({ ...f, viral_formula: !f.viral_formula }))}
                  className={`w-12 h-7 rounded-full transition-colors relative ${form.viral_formula ? "bg-[#E63946]" : "bg-black/10"}`}
                  data-testid="viral-toggle">
                  <div className={`w-5 h-5 rounded-full bg-white absolute top-1 transition-transform ${form.viral_formula ? "translate-x-6" : "translate-x-1"}`} />
                </button>
              </div>

              {error && <p className="text-sm text-[#E63946]" data-testid="error-msg">{error}</p>}

              <button onClick={generate} disabled={loading}
                className="btn-primary w-full py-4 flex items-center justify-center gap-2 disabled:opacity-50"
                data-testid="generate-btn">
                {loading ? <><Loader className="w-4 h-4 animate-spin" /> Generating...</> : <><Sparkles className="w-4 h-4" /> Generate Script</>}
              </button>
            </div>

            {/* Right — Output */}
            <div className="lg:col-span-3">
              {result ? (
                <div className="bg-[#f2f1ee] rounded-2xl p-6 relative" data-testid="script-output">
                  <div className="flex items-center justify-between mb-4">
                    <p className="text-sm font-semibold">Generated Script</p>
                    <div className="flex gap-2">
                      <button onClick={downloadScript} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-xs font-medium hover:bg-black/[0.04]" data-testid="download-script-btn">
                        <Download className="w-3.5 h-3.5" /> Download
                      </button>
                      <button onClick={copyScript} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-xs font-medium hover:bg-black/[0.04]">
                        {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  <div className="prose prose-sm max-w-none whitespace-pre-wrap text-[#141414] leading-relaxed text-[14px]" style={{ fontFamily: "'Inter', monospace" }}>
                    {result.script}
                  </div>
                  <div className="mt-4 pt-4 border-t border-black/[0.06] flex items-center justify-between text-xs text-[#141414b2]">
                    <span>Credits used: {result.credits_used}</span>
                    <span>Remaining: {result.credits_remaining}</span>
                  </div>
                </div>
              ) : (
                <div className="bg-[#f2f1ee] rounded-2xl p-12 text-center min-h-[400px] flex flex-col items-center justify-center">
                  <Sparkles className="w-10 h-10 text-[#141414]/10 mb-4" />
                  <p className="text-[#141414b2] text-sm">Your generated script will appear here</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
