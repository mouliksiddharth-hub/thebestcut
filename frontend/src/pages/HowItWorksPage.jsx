import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Film, Users, LayoutGrid, Clapperboard, Video, Truck, Lock, Check } from "lucide-react";

const PIPELINE = [
  {
    num: "01", title: "Brief", icon: Film, color: "#E63946", agencyOnly: false,
    desc: "Every project starts with a creative brief. Define your product, target audience, platform, and campaign objectives.",
    details: [
      "Upload brand assets, reference videos, and mood boards",
      "Set campaign parameters: platform, duration, tone, language",
      "AI parses your brief and suggests optimizations",
      "Shared with all assigned vendors and stakeholders",
    ],
  },
  {
    num: "02", title: "Script Generation", icon: Film, color: "#F59E0B", agencyOnly: false,
    desc: "AI crafts conversion-optimized scripts tailored to your platform and audience. Choose your hook style, toggle the Viral Formula, and get production-ready copy in seconds.",
    details: [
      "AI Script (50 credits) — fast, platform-specific ad copy",
      "AI Enhanced Script (100 credits) — includes camera directions, timing cues, music notes",
      "Human Writer (INR 1,999) — professional copywriter, 48-hour delivery",
      "Version management: compare v1 AI vs v2 Edited vs v3 Uploaded side by side",
    ],
  },
  {
    num: "03", title: "Character Generation", icon: Users, color: "#10B981", agencyOnly: false,
    desc: "Build hyper-realistic brand characters. Choose ethnicity, age, style, expression — get 4 variations in parallel.",
    details: [
      "Realism mode (200 credits) — photorealistic studio portraits via Flux",
      "Hyperreal mode (300 credits) — cinematic, dramatic lighting, film grain",
      "4 parallel variations: Talking Head, Studio Portrait, Cinematic, Casual",
      "Custom aspect ratios: 1:1, 16:9, 9:16, 4:3, 3:4",
    ],
  },
  {
    num: "04", title: "Storyboard", icon: LayoutGrid, color: "#3B82F6", agencyOnly: false,
    desc: "From script to visual storyboard. AI parses your script into shots, then generates each panel with your character for consistency.",
    details: [
      "Upload a character reference image for Flux Kontext consistency across all panels",
      "3 panels (300 credits), 5 panels (500), or 8 panels (800)",
      "Gemini generates per-panel prompts describing framing, clothing, environment",
      "Styles: Cinematic, Illustrated, Minimalist, Comic Book, Documentary",
    ],
  },
  {
    num: "05", title: "Production", icon: Clapperboard, color: "#8B5CF6", agencyOnly: true,
    desc: "Assemble all assets into production. Upload final footage, add per-file feedback, manage vendor deliverables, and iterate with version control.",
    details: [
      "Asset uploads with visual thumbnails for each production file",
      "Per-file text feedback from agency, vendors, or clients",
      "Version management with approval gates before delivery",
      "Multi-vendor comparison: see all vendor outputs side by side",
    ],
  },
  {
    num: "06", title: "Delivery", icon: Truck, color: "#06B6D4", agencyOnly: true,
    desc: "Final video upload, client review, and delivery. Select the winning vendor, export the complete package, and archive the project.",
    details: [
      "Upload final cut videos with inline playback and timestamped feedback",
      "Select Final Vendor dropdown for multi-vendor projects",
      "Export Package: final video + script + storyboard + all assets",
      "Version history archive for audit trail and future reference",
    ],
  },
];

export default function HowItWorksPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/")} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex items-center gap-2">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-7 h-7 object-contain" />
            <span className="text-sm font-bold">The Best Cut</span>
          </div>
        </div>
      </header>

      <main className="pt-28 pb-20 px-6">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[64px] font-black uppercase tracking-tight mb-4" style={{ letterSpacing: "-0.02em" }}>
            How It Works
          </h1>
          <p className="text-[18px] text-[#141414b2] max-w-2xl mb-6" style={{ letterSpacing: "-0.4px" }}>
            We apply the same rigorous filmmaking pipeline that top agencies use — then accelerate every stage with AI.
          </p>
          <p className="text-sm text-[#141414]/50 mb-16">
            The first 4 stages are available to all users. Stages 5-6 are exclusive to <strong>Agency Mode</strong> for team-based production at scale.
          </p>

          <div className="space-y-12">
            {PIPELINE.map((stage, idx) => {
              const Icon = stage.icon;
              return (
                <div key={stage.num} className="relative" data-testid={`pipeline-step-${stage.num}`}>
                  {/* Connector line */}
                  {idx < PIPELINE.length - 1 && (
                    <div className="absolute left-[23px] top-[56px] bottom-[-48px] w-[2px] bg-black/[0.06]" />
                  )}

                  <div className="flex gap-6">
                    {/* Number circle */}
                    <div className="flex-shrink-0">
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center relative" style={{ background: `${stage.color}15` }}>
                        <span className="text-lg font-black" style={{ color: stage.color }}>{stage.num}</span>
                        {stage.agencyOnly && (
                          <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#141414] flex items-center justify-center">
                            <Lock className="w-2.5 h-2.5 text-white" />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 pb-4">
                      <div className="flex items-center gap-3 mb-2">
                        <h2 className="text-xl font-bold">{stage.title}</h2>
                        {stage.agencyOnly && (
                          <span className="px-2 py-0.5 rounded-full bg-[#141414] text-white text-[10px] font-semibold uppercase tracking-wider">Agency Only</span>
                        )}
                      </div>
                      <p className="text-[15px] text-[#141414b2] leading-relaxed mb-4" style={{ letterSpacing: "-0.3px" }}>{stage.desc}</p>
                      <div className="bg-[#f2f1ee] rounded-xl p-5 space-y-2.5">
                        {stage.details.map((d, i) => (
                          <div key={i} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: stage.color }} />
                            <span className="text-sm text-[#141414]/70 leading-relaxed">{d}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Agency CTA */}
          <div className="mt-16 p-8 rounded-2xl bg-[#141414] text-white text-center">
            <h3 className="text-2xl font-bold mb-2">Unlock the Full Pipeline</h3>
            <p className="text-sm text-white/60 mb-6 max-w-lg mx-auto">
              Stages 5-6 (Production, Delivery) are available exclusively in Agency Mode — built for teams that need multi-vendor collaboration, approval gates, and client feedback workflows.
            </p>
            <button onClick={() => navigate("/agency")} className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors" style={{ letterSpacing: "-0.4px" }}>
              Explore Agency Mode <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="text-center mt-10">
            <button onClick={() => navigate("/dashboard")} className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-white text-[#141414] font-semibold text-sm border border-black/[0.08] hover:bg-[#f2f1ee] transition-colors" style={{ letterSpacing: "-0.4px" }}>
              Start Creating <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
