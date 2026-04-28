import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useInView, AnimatePresence } from "framer-motion";
import Marquee from "react-fast-marquee";
import { ArrowRight, Sparkles, Film, Users, LayoutGrid, Lock, Volume2, VolumeX, Loader, Menu, X, ChevronRight, Check, Type, Palette, Clapperboard, Video, Calculator, BookOpen, Target, TrendingUp, Building2, ShoppingBag, Megaphone, Smartphone, Globe, Zap, DollarSign, BarChart3, ChevronDown } from "lucide-react";
import { useAuth } from "../App";

const MARQUEE_IMAGES = [
  "/marquee/dark1.png",
  "/marquee/light1.png",
  "/marquee/dark2.png",
  "/marquee/light2.png",
  "/marquee/dark3.png",
  "/marquee/light3.png",
  "/marquee/dark4.png",
  "/marquee/light4.png",
  "/marquee/dark5.png",
  "/marquee/light5.png",
  "/marquee/dark6.png",
  "/marquee/light6.png",
];

const LOCKED_TEMPLATES = [
  "Talking Head Avatar", "Product Showcase", "Testimonial Reel", "Behind The Scenes",
  "App Demo Walk", "Brand Story", "Comparison Ad", "Tutorial Style",
  "Cinematic Promo", "Social Proof Reel", "UGC Mashup", "Event Teaser",
];

const templateVideos = {
  ugc_with_product: { url: "/videos/with_product.mp4?v=5" },
  ugc_without_product: { url: "/videos/without_product.mp4?v=4" }
};

const EDIT_TABS = [
  {
    id: "script", label: "Script", icon: Type,
    command: "Write a 30s skincare ad with a confident hook",
    steps: ["Analyzing brand voice", "Crafting hook sequence", "Optimizing for retention"],
    response: "Script ready. 3-act structure with pattern-interrupt hook.",
    image: "https://images.unsplash.com/photo-1752137666154-34d38ba92dd7?w=700&h=500&fit=crop&q=80",
  },
  {
    id: "character", label: "Character", icon: Palette,
    command: "Create a 25-year-old Indian woman, studio portrait",
    steps: ["Generating facial features", "Applying studio lighting", "Rendering 4 variations"],
    response: "4 character variations ready. Pick your brand face.",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=700&h=500&fit=crop&q=80",
  },
  {
    id: "storyboard", label: "Storyboard", icon: Clapperboard,
    command: "Convert this script into a 5-panel storyboard",
    steps: ["Parsing script into shots", "Matching character consistency", "Rendering panels"],
    response: "5-panel storyboard with matched characters.",
    image: "https://images.unsplash.com/photo-1637248578458-934f03db3ea2?w=700&h=500&fit=crop&q=80",
  },
  {
    id: "production", label: "Production", icon: Video,
    command: "Render final video with captions and music",
    steps: ["Assembling all assets", "Adding motion & transitions", "Encoding in 1080p"],
    response: "Video rendered. Ready for delivery.",
    image: "https://images.unsplash.com/photo-1764557175375-9e2bea91530e?w=700&h=500&fit=crop&q=80",
  },
];

const NAV_MENUS = {
  product: {
    label: "Product",
    items: [
      { icon: Type, title: "Script Generator", desc: "AI-powered ad scripts in seconds", href: "/script-generator" },
      { icon: Palette, title: "Character AI", desc: "Hyper-realistic brand characters", href: "/character-generator" },
      { icon: Clapperboard, title: "Storyboard Maker", desc: "Visual storyboards from scripts", href: "/storyboard-maker" },
      { icon: Film, title: "Video Templates", desc: "UGC, product ads & more", href: "/templates" },
      { icon: Building2, title: "Agency Mode", desc: "Full production pipeline", href: "/agency" },
    ]
  },
  resources: {
    label: "Resources",
    items: [
      { icon: Calculator, title: "ROI Calculator", desc: "See your potential savings", href: "/roi-calculator" },
      { icon: BookOpen, title: "How It Works", desc: "Our filmmaking pipeline", href: "/how-it-works" },
      { icon: BarChart3, title: "Case Studies", desc: "Results from real brands", href: "/case-studies" },
      { icon: Zap, title: "API & Integrations", desc: "Connect with your stack", href: "/integrations" },
    ]
  },
};

/* ─── HELPERS ─── */

function FadeIn({ children, className = "", delay = 0 }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-80px" });
  return (
    <motion.div ref={ref} initial={{ opacity: 0, y: 30 }} animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }} className={className}>
      {children}
    </motion.div>
  );
}

/* Video text — invideo.io technique: mix-blend-screen on white bg */
function VideoText({ children }) {
  return (
    <span className="relative inline-block align-baseline" style={{ isolation: "isolate" }}>
      <span
        className="absolute inset-0 z-0 overflow-hidden rounded-lg"
        style={{ background: "linear-gradient(135deg, #b71c1c, #E63946, #d32f2f, #c62828)" }}
      >
        <video
          autoPlay muted loop playsInline
          src="/videos/with_product.mp4"
          className="absolute inset-0 w-full h-full object-cover"
          style={{ filter: "brightness(0.7) saturate(2) hue-rotate(-10deg)", mixBlendMode: "multiply" }}
        />
      </span>
      <span
        className="relative z-10 block bg-white"
        style={{ mixBlendMode: "screen" }}
      >
        {children}
      </span>
    </span>
  );
}

/* ─── EDIT LIKE YOU THINK ─── */

function EditLikeYouThink({ onStart }) {
  const [activeTab, setActiveTab] = useState(0);
  const [phase, setPhase] = useState("typing");
  const [typedLen, setTypedLen] = useState(0);
  const [visSteps, setVisSteps] = useState(0);
  const tab = EDIT_TABS[activeTab];

  useEffect(() => { setPhase("typing"); setTypedLen(0); setVisSteps(0); }, [activeTab]);

  useEffect(() => {
    if (phase === "typing" && typedLen < tab.command.length) {
      const t = setTimeout(() => setTypedLen((l) => l + 1), 25);
      return () => clearTimeout(t);
    }
    if (phase === "typing" && typedLen >= tab.command.length) {
      const t = setTimeout(() => setPhase("processing"), 400);
      return () => clearTimeout(t);
    }
  }, [phase, typedLen, tab.command.length]);

  useEffect(() => {
    if (phase === "processing" && visSteps < tab.steps.length) {
      const t = setTimeout(() => setVisSteps((s) => s + 1), 700);
      return () => clearTimeout(t);
    }
    if (phase === "processing" && visSteps >= tab.steps.length) {
      const t = setTimeout(() => setPhase("done"), 500);
      return () => clearTimeout(t);
    }
  }, [phase, visSteps, tab.steps.length]);

  useEffect(() => {
    if (phase === "done") {
      const t = setTimeout(() => setActiveTab((i) => (i + 1) % EDIT_TABS.length), 2800);
      return () => clearTimeout(t);
    }
  }, [phase]);

  const progress = phase === "typing" ? (typedLen / tab.command.length) * 0.4
    : phase === "processing" ? 0.4 + (visSteps / tab.steps.length) * 0.4
    : 1;

  return (
    <section className="py-24 px-6" data-testid="edit-like-you-think">
      <div className="max-w-[1400px] mx-auto">
        <FadeIn>
          <h2 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[68px] lg:text-[80px] lg:leading-[84px] font-black uppercase tracking-tight text-center mb-8" style={{ letterSpacing: "-0.02em" }}>
            Edit Like You Think
          </h2>
        </FadeIn>

        <FadeIn delay={0.1}>
          <div className="flex justify-center gap-3 mb-12 flex-wrap">
            {EDIT_TABS.map((t, i) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(i)}
                  data-testid={`edit-tab-${t.id}`}
                  className={`relative px-5 py-2.5 rounded-full text-sm font-medium transition-all flex items-center gap-2 overflow-hidden border ${
                    i === activeTab
                      ? "bg-[#141414] text-white border-[#141414]"
                      : "bg-white text-[#141414b2] border-black/15 hover:bg-gray-50"
                  }`}
                  style={{ letterSpacing: "-0.4px" }}
                >
                  {i === activeTab && (
                    <motion.div
                      className="absolute bottom-0 left-0 h-[2px] bg-[#E63946]"
                      style={{ width: `${progress * 100}%` }}
                      transition={{ duration: 0.1 }}
                    />
                  )}
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </FadeIn>

        <FadeIn delay={0.2}>
          <div className="grid lg:grid-cols-2 gap-6 max-w-6xl mx-auto items-stretch">
            {/* Left — Command Interface (dark card like invideo) */}
            <div className="bg-[#1f1f1f] rounded-2xl p-6 sm:p-8 flex flex-col min-h-[380px] text-white">
              {/* Terminal header */}
              <div className="flex items-center gap-1.5 mb-6 pb-4 border-b border-white/10">
                <div className="w-2.5 h-2.5 rounded-full bg-[#E63946]" />
                <div className="w-2.5 h-2.5 rounded-full bg-yellow-400/60" />
                <div className="w-2.5 h-2.5 rounded-full bg-green-400/60" />
                <span className="ml-3 text-[10px] text-white/40 tracking-wider uppercase" style={{ fontFamily: "'Inter', monospace" }}>
                  the-best-cut / {tab.id}
                </span>
              </div>

              {/* User command */}
              <div className="flex items-start gap-3 mb-5">
                <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Sparkles className="w-3.5 h-3.5 text-white/50" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] text-white/40 uppercase tracking-wider mb-1">You</p>
                  <p className="text-white text-[15px] leading-relaxed">
                    {tab.command.slice(0, typedLen)}
                    {phase === "typing" && (
                      <span className="inline-block w-[2px] h-[15px] bg-[#E63946] ml-0.5 align-middle animate-pulse" />
                    )}
                  </p>
                </div>
              </div>

              {/* Processing steps */}
              <AnimatePresence>
                {(phase === "processing" || phase === "done") && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="ml-10 space-y-2.5 mb-5">
                    {tab.steps.map((step, i) => (
                      <motion.div
                        key={step}
                        initial={{ opacity: 0, x: -8 }}
                        animate={i < visSteps ? { opacity: 1, x: 0 } : { opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="flex items-center gap-2.5"
                      >
                        {i < visSteps - 1 || phase === "done" ? (
                          <div className="w-4 h-4 rounded-full bg-green-500/20 flex items-center justify-center flex-shrink-0">
                            <Check className="w-2.5 h-2.5 text-green-400" />
                          </div>
                        ) : (
                          <Loader className="w-4 h-4 animate-spin text-[#E63946] flex-shrink-0" />
                        )}
                        <span className="text-xs text-white/50">{step}</span>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* AI Response */}
              <div className="mt-auto">
                <AnimatePresence>
                  {phase === "done" && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.4 }}
                      className="flex items-start gap-3 pt-4 border-t border-white/10"
                    >
                      <div className="w-7 h-7 rounded-lg bg-[#E63946]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Film className="w-3.5 h-3.5 text-[#E63946]" />
                      </div>
                      <div className="flex-1">
                        <p className="text-[10px] text-[#E63946]/60 uppercase tracking-wider mb-1">The Best Cut</p>
                        <p className="text-white text-[15px] leading-relaxed">{tab.response}</p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Right — Preview */}
            <div className="relative rounded-2xl overflow-hidden bg-black min-h-[380px]">
              <AnimatePresence mode="wait">
                <motion.img
                  key={tab.id}
                  src={tab.image}
                  alt={tab.label}
                  className="absolute inset-0 w-full h-full object-cover"
                  initial={{ opacity: 0, scale: 1.06 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                />
              </AnimatePresence>
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-md text-[11px] text-white/90 border border-white/10">
                  <tab.icon className="w-3 h-3" />
                  {tab.label} Output
                </span>
                <button
                  onClick={onStart}
                  className="px-4 py-2 rounded-full bg-[#E63946] text-white text-xs font-semibold hover:bg-[#d62f3c] transition-colors"
                  data-testid="edit-section-cta"
                  style={{ letterSpacing: "-0.4px" }}
                >
                  Try it <ArrowRight className="w-3 h-3 inline ml-1" />
                </button>
              </div>
            </div>
          </div>
        </FadeIn>
      </div>
    </section>
  );
}

/* ─── NAV DROPDOWN ─── */

function NavDropdown({ menu }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        className="flex items-center gap-1 text-sm text-[#141414b2] hover:text-[#141414] transition-colors py-2"
        style={{ letterSpacing: "-0.4px" }}
        data-testid={`nav-menu-${menu.label.toLowerCase().replace(/\s/g, "-")}`}
      >
        {menu.label}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full left-1/2 -translate-x-1/2 pt-2 z-50"
          >
            <div className="bg-white rounded-2xl border border-black/[0.08] shadow-xl shadow-black/[0.06] p-2 min-w-[320px]">
              {menu.items.map((item) => {
                const Icon = item.icon;
                const Tag = item.href ? "a" : "div";
                return (
                  <Tag
                    key={item.title}
                    href={item.href || undefined}
                    className="flex items-start gap-3 p-3 rounded-xl hover:bg-[#f5f5f3] transition-colors cursor-pointer group"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#f2f1ee] group-hover:bg-white flex items-center justify-center flex-shrink-0 transition-colors">
                      <Icon className="w-4 h-4 text-[#141414]/60" />
                    </div>
                    <div>
                      <p className="text-[14px] font-semibold text-[#141414] leading-tight">{item.title}</p>
                      <p className="text-[12px] text-[#141414]/50 mt-0.5" style={{ letterSpacing: "-0.3px" }}>{item.desc}</p>
                    </div>
                  </Tag>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ─── ROI CALCULATOR ─── */

function ROICalculator() {
  const [adsPerMonth, setAdsPerMonth] = useState(20);
  const [costPerAd, setCostPerAd] = useState(15000);
  const [workflow, setWorkflow] = useState("full"); // "script" | "character" | "full"

  const WORKFLOWS = { script: 50, character: 250, full: 750 };
  const creditsPerAd = WORKFLOWS[workflow];
  // Auto-select best tier based on total credits needed
  const totalCredits = adsPerMonth * creditsPerAd;
  const ratePerCredit = totalCredits >= 100000 ? 1.5 : totalCredits >= 10000 ? 2 : 3;

  const traditionalCost = adsPerMonth * costPerAd;
  const aiCost = Math.round(totalCredits * ratePerCredit);
  const savings = traditionalCost - aiCost;
  const savingsPercent = traditionalCost > 0 ? Math.round((savings / traditionalCost) * 100) : 0;

  return (
    <section id="roi" className="py-24 px-6" data-testid="roi-calculator">
      <div className="max-w-[1400px] mx-auto">
        <FadeIn>
          <h2 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[68px] lg:text-[80px] lg:leading-[84px] font-black uppercase tracking-tight text-center mb-4" style={{ letterSpacing: "-0.02em" }}>
            ROI Calculator
          </h2>
          <p className="text-[16px] sm:text-[18px] text-[#141414b2] max-w-lg mx-auto text-center mb-16" style={{ letterSpacing: "-0.4px" }}>
            See how much your team saves by switching to AI-powered video production.
          </p>
        </FadeIn>

        <FadeIn delay={0.1}>
          <div className="grid lg:grid-cols-2 gap-8 max-w-5xl mx-auto items-start">
            {/* Left — Sliders */}
            <div className="bg-[#f2f1ee] rounded-2xl p-8">
              <div className="mb-8">
                <div className="flex justify-between items-center mb-3">
                  <label className="text-sm font-semibold text-[#141414]">Video ads per month</label>
                  <span className="text-sm font-bold text-[#E63946] tabular-nums">{adsPerMonth}</span>
                </div>
                <input
                  type="range" min="1" max="100" value={adsPerMonth}
                  onChange={e => setAdsPerMonth(+e.target.value)}
                  className="w-full h-2 rounded-full appearance-none cursor-pointer"
                  style={{ background: `linear-gradient(to right, #E63946 ${adsPerMonth}%, #d5d4d0 ${adsPerMonth}%)` }}
                  data-testid="roi-ads-slider"
                />
                <div className="flex justify-between text-[11px] text-[#141414]/30 mt-1">
                  <span>1</span><span>50</span><span>100</span>
                </div>
              </div>

              <div className="mb-8">
                <div className="flex justify-between items-center mb-3">
                  <label className="text-sm font-semibold text-[#141414]">Current cost per ad (INR)</label>
                  <span className="text-sm font-bold text-[#E63946] tabular-nums">Rs. {costPerAd.toLocaleString("en-IN")}</span>
                </div>
                <input
                  type="range" min="2000" max="50000" step="1000" value={costPerAd}
                  onChange={e => setCostPerAd(+e.target.value)}
                  className="w-full h-2 rounded-full appearance-none cursor-pointer"
                  style={{ background: `linear-gradient(to right, #E63946 ${((costPerAd - 2000) / 48000) * 100}%, #d5d4d0 ${((costPerAd - 2000) / 48000) * 100}%)` }}
                  data-testid="roi-cost-slider"
                />
                <div className="flex justify-between text-[11px] text-[#141414]/30 mt-1">
                  <span>Rs. 2,000</span><span>Rs. 25,000</span><span>Rs. 50,000</span>
                </div>
              </div>

              <div>
                <label className="text-sm font-semibold text-[#141414] mb-2 block">Workflow per ad</label>
                <div className="flex gap-2">
                  {[
                    { id: "script", label: "Script Only", credits: "50 credits" },
                    { id: "character", label: "Script + Character", credits: "250 credits" },
                    { id: "full", label: "Full Pipeline", credits: "750 credits" },
                  ].map(w => (
                    <button key={w.id} onClick={() => setWorkflow(w.id)}
                      className={`flex-1 py-2.5 rounded-xl text-center border transition-colors ${workflow === w.id ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.06] hover:bg-white"}`}>
                      <p className="text-xs font-semibold">{w.label}</p>
                      <p className={`text-[10px] mt-0.5 ${workflow === w.id ? "text-white/50" : "text-[#141414]/30"}`}>{w.credits}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right — Results */}
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#141414]/40 uppercase tracking-wider mb-1">Traditional cost</p>
                  <p className="text-[28px] font-black text-[#141414]/30 tabular-nums" data-testid="roi-traditional-cost">Rs. {traditionalCost.toLocaleString("en-IN")}<span className="text-sm font-normal">/mo</span></p>
                </div>
                <DollarSign className="w-8 h-8 text-[#141414]/10" />
              </div>

              <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#141414]/40 uppercase tracking-wider mb-1">With The Best Cut</p>
                  <p className="text-[28px] font-black text-[#141414] tabular-nums" data-testid="roi-ai-cost">Rs. {aiCost.toLocaleString("en-IN")}<span className="text-sm font-normal">/mo</span></p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-[#141414]/30">{totalCredits.toLocaleString()} credits</p>
                  <p className="text-[10px] text-[#141414]/30">@ Rs. {ratePerCredit}/credit</p>
                </div>
              </div>

              <div className="bg-[#E63946] rounded-2xl p-6 flex items-center justify-between text-white">
                <div>
                  <p className="text-xs text-white/60 uppercase tracking-wider mb-1">You save</p>
                  <p className="text-[36px] font-black tabular-nums" data-testid="roi-savings">Rs. {savings.toLocaleString("en-IN")}<span className="text-sm font-normal">/mo</span></p>
                </div>
                <div className="text-right">
                  <p className="text-[40px] font-black tabular-nums" data-testid="roi-percent">{savingsPercent}%</p>
                  <p className="text-xs text-white/60">cost reduction</p>
                </div>
              </div>
            </div>
          </div>
        </FadeIn>
      </div>
    </section>
  );
}

/* ─── MAIN ─── */

export default function LandingPage() {
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const [prompt, setPrompt] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [muted, setMuted] = useState({ ugc_with_product: true, ugc_without_product: true });
  const [loading, setLoading] = useState({ ugc_with_product: true, ugc_without_product: true });
  const videoRefs = useRef({});

  const handleStart = () => { if (user) navigate("/dashboard"); else login(); };

  const toggleMute = (id) => {
    const v = videoRefs.current[id];
    if (v) { v.muted = !v.muted; setMuted(p => ({ ...p, [id]: v.muted })); }
  };

  return (
    <div className="min-h-screen bg-white text-[#141414]" style={{ fontFamily: "'Inter', sans-serif" }}>

      {/* ─── NAV ─── */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-black/[0.06]">
        <div className="max-w-[1400px] mx-auto px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate("/")}>
              <img src="/logo-black.svg" alt="The Best Cut" className="w-8 h-8 object-contain" />
              <span className="text-[16px] font-bold tracking-tight">The Best Cut</span>
            </div>
            <div className="hidden lg:flex items-center gap-1">
              {Object.values(NAV_MENUS).map((menu) => (
                <NavDropdown key={menu.label} menu={menu} />
              ))}
              <a href="/use-cases" className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-3 py-2" style={{ letterSpacing: "-0.4px" }}>Use Cases</a>
              <a href="/templates" className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-3 py-2" style={{ letterSpacing: "-0.4px" }}>Templates</a>
              <a href="/pricing" className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-3 py-2" style={{ letterSpacing: "-0.4px" }}>Pricing</a>
            </div>
          </div>
          <div className="hidden lg:flex items-center gap-3">
            <button onClick={handleStart} className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-4 py-2" style={{ letterSpacing: "-0.4px" }}>
              Log in
            </button>
            <button onClick={handleStart} className="text-sm bg-[#E63946] text-white px-5 py-2.5 rounded-full font-semibold hover:bg-[#d62f3c] transition-colors" data-testid="nav-start-btn" style={{ letterSpacing: "-0.4px" }}>
              Start Creating
            </button>
          </div>
          <button onClick={() => setMobileMenu(!mobileMenu)} className="lg:hidden text-[#141414]">
            {mobileMenu ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
        {mobileMenu && (
          <div className="lg:hidden bg-white border-t border-black/[0.06] px-6 py-5 space-y-4 max-h-[80vh] overflow-y-auto">
            {Object.values(NAV_MENUS).map((menu) => (
              <div key={menu.label}>
                <p className="text-xs text-[#141414]/40 uppercase tracking-wider mb-2 font-semibold">{menu.label}</p>
                {menu.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a key={item.title} href={item.href || "#"} onClick={() => setMobileMenu(false)}
                      className="flex items-center gap-3 py-2 text-[#141414b2] hover:text-[#141414]">
                      <Icon className="w-4 h-4" />
                      <span className="text-sm">{item.title}</span>
                    </a>
                  );
                })}
              </div>
            ))}
            <div className="pt-3 border-t border-black/[0.06]">
              <button onClick={handleStart} className="w-full bg-[#E63946] text-white py-2.5 rounded-full font-semibold">Start Creating</button>
            </div>
          </div>
        )}
      </nav>

      {/* ─── HERO ─── */}
      <section className="relative min-h-screen flex flex-col items-center justify-center px-6 pt-24 pb-16 overflow-hidden bg-white">
        <div className="relative z-20 max-w-5xl mx-auto text-center">
          <FadeIn>
            <h1 className="text-[52px] leading-[56px] sm:text-[68px] sm:leading-[72px] lg:text-[92px] lg:leading-[98px] font-black uppercase tracking-tight mb-6" style={{ letterSpacing: "-0.02em" }}>
              Direct the{" "}
              <VideoText>Future.</VideoText>
              <br />
              <span className="text-[#141414]/40">Generate at Scale.</span>
            </h1>
          </FadeIn>

          <FadeIn delay={0.1}>
            <p className="text-[18px] sm:text-[20px] leading-[28px] text-[#141414b2] max-w-2xl mx-auto mb-10" style={{ letterSpacing: "-0.4px" }}>
              Professional filmmaking as the foundation. AI as the engine.
              Script, cast, storyboard, and produce video ads — in seconds, not weeks.
            </p>
          </FadeIn>

          <FadeIn delay={0.2}>
            <div className="max-w-[800px] mx-auto">
              <button onClick={handleStart}
                className="bg-[#E63946] text-white px-10 py-4 rounded-full font-semibold text-sm sm:text-[16px] hover:bg-[#d62f3c] transition-colors"
                data-testid="hero-generate-btn"
                style={{ letterSpacing: "-0.4px" }}>
                User Dashboard
              </button>
            </div>
          </FadeIn>

          <FadeIn delay={0.3}>
            <div className="flex items-center justify-center gap-6 mt-8 text-xs text-[#141414]/40">
              <span className="flex items-center gap-1.5"><Film className="w-3.5 h-3.5" /> UGC Ads</span>
              <span className="w-1 h-1 rounded-full bg-[#141414]/20" />
              <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Character AI</span>
              <span className="w-1 h-1 rounded-full bg-[#141414]/20" />
              <span className="flex items-center gap-1.5"><LayoutGrid className="w-3.5 h-3.5" /> Storyboards</span>
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ─── LIVE TEMPLATES ─── */}
      <section id="templates" className="py-20 px-6">
        <div className="max-w-[1400px] mx-auto">
          <FadeIn>
            <div className="text-center mb-12">
              <h2 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[68px] lg:text-[80px] lg:leading-[84px] font-black uppercase tracking-tight mb-3" style={{ letterSpacing: "-0.02em" }}>
                See It In Action
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#141414b2] max-w-lg mx-auto" style={{ letterSpacing: "-0.4px" }}>
                Real outputs from our production engine. Not mockups — real AI-generated video ads.
              </p>
            </div>
          </FadeIn>

          <FadeIn delay={0.05}>
            <div className="flex flex-nowrap items-center justify-start lg:justify-center overflow-x-auto gap-4 mb-10 pb-1" style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
              {["UGC Ads", "Product Ads", "Testimonials", "Brand Films", "Tutorials", "Social Media"].map((cat) => (
                <span key={cat} className="text-[13px] whitespace-nowrap text-[#141414]/30 font-medium" style={{ letterSpacing: "-0.3px" }}>
                  {cat}
                </span>
              ))}
            </div>
          </FadeIn>

          <FadeIn delay={0.1}>
            <div className="relative">
              <div className="flex gap-3 overflow-x-auto pb-4 snap-x snap-mandatory scrollbar-hide" style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
                {/* Live video templates */}
                {[
                  { id: "ugc_with_product", label: "Skincare Product Promo", desc: "E-commerce, D2C" },
                  { id: "ugc_without_product", label: "Brand Awareness", desc: "Platforms, apps" },
                ].map((t) => (
                  <div key={t.id} className="flex-shrink-0 w-[260px] snap-center">
                    <div className="group relative rounded-xl overflow-hidden bg-black aspect-[9/16]">
                      {loading[t.id] && (
                        <div className="absolute inset-0 flex items-center justify-center z-10 bg-black">
                          <Loader className="w-5 h-5 animate-spin text-white/40" />
                        </div>
                      )}
                      <video
                        ref={el => videoRefs.current[t.id] = el}
                        src={templateVideos[t.id].url}
                        className="absolute inset-0 w-full h-full object-cover"
                        autoPlay loop muted playsInline
                        onLoadedData={() => setLoading(p => ({ ...p, [t.id]: false }))}
                      />
                      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                        <div className="absolute bottom-3 left-0 right-0 px-3 flex justify-center gap-2">
                          <button onClick={() => toggleMute(t.id)}
                            className="px-4 py-2 rounded-full text-sm font-medium text-white/90 bg-white/15 hover:bg-[#1f1f1f]/90 backdrop-blur-lg border-0"
                            data-testid={`mute-${t.id}`}>
                            {muted[t.id] ? "Unmute" : "Mute"}
                          </button>
                          <button onClick={handleStart}
                            className="px-4 py-2 rounded-full text-sm font-medium text-white/90 bg-white/15 hover:bg-[#1f1f1f]/90 backdrop-blur-lg"
                            data-testid={`try-${t.id}`}>
                            Generate
                          </button>
                        </div>
                      </div>
                    </div>
                    <p className="text-[14px] font-semibold mt-2.5">{t.label}</p>
                    <p className="text-[12px] text-[#141414]/50">{t.desc}</p>
                  </div>
                ))}

                {/* Agency-only templates — blurred with lock */}
                {[
                  { id: "testimonial_reel", label: "Testimonial Reel", desc: "Social proof ads" },
                  { id: "cinematic_promo", label: "Cinematic Promo", desc: "High-end brand film" },
                  { id: "product_showcase", label: "Product Showcase", desc: "Hero product shots" },
                  { id: "comparison_ad", label: "Comparison Ad", desc: "Before vs after" },
                  { id: "tutorial_style", label: "Tutorial Style", desc: "How-to content" },
                  { id: "brand_story", label: "Brand Story", desc: "Origin narrative" },
                  { id: "app_demo_walk", label: "App Demo Walk", desc: "Feature highlights" },
                  { id: "event_teaser", label: "Event Teaser", desc: "Launch & hype" },
                ].map((t) => (
                  <div key={t.id} className="flex-shrink-0 w-[260px] snap-center">
                    <div className="group relative rounded-xl overflow-hidden aspect-[9/16]">
                      <img src={`/templates/${t.id}.png`} alt={t.label}
                        className="absolute inset-0 w-full h-full object-cover"
                        loading="lazy"
                        style={{ filter: "blur(6px) brightness(0.9)", transform: "scale(1.1)" }} />
                      <div className="absolute inset-0 bg-white/30 flex items-center justify-center z-10">
                        <div className="text-center">
                          <Lock className="w-8 h-8 text-[#141414]/20 mx-auto mb-2" />
                          <span className="text-[#141414]/50 font-semibold text-xs tracking-wide">Agency Access Only</span>
                        </div>
                      </div>
                    </div>
                    <p className="text-[14px] font-semibold mt-2.5">{t.label}</p>
                    <p className="text-[12px] text-[#141414]/50">{t.desc}</p>
                  </div>
                ))}

                {/* Generator templates — unlocked, at the end */}
                {[
                  { id: "script_generator", label: "Script Generator", desc: "AI-powered ad scripts", route: "/script-generator" },
                  { id: "character_generator", label: "Character Generator", desc: "Hyper-realistic characters", route: "/character-generator" },
                  { id: "storyboard_maker", label: "Storyboard Maker", desc: "Script to visual panels", route: "/storyboard-maker" },
                ].map((t) => (
                  <div key={t.id} className="flex-shrink-0 w-[260px] snap-center">
                    <div className="group relative rounded-xl overflow-hidden aspect-[9/16] cursor-pointer"
                      onClick={() => navigate(t.route)}>
                      <img src={`/templates/${t.id}.png`} alt={t.label}
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" loading="lazy" />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
                    </div>
                    <p className="text-[14px] font-semibold mt-2.5">{t.label}</p>
                    <p className="text-[12px] text-[#141414]/50">{t.desc}</p>
                  </div>
                ))}
              </div>
              {/* Fade edges */}
              <div className="absolute right-0 top-0 bottom-4 w-24 bg-gradient-to-l from-white to-transparent pointer-events-none z-10" />
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ─── BUILT FOR SCALE (AGENCY MODE) ─── */}
      <section id="agency" className="pt-10 pb-12 relative overflow-hidden bg-[#141414] min-h-[600px]">
        <div className="absolute inset-0">
          <div className="opacity-50">
            <Marquee speed={25} gradient={false} className="mb-3">
              {[...MARQUEE_IMAGES, ...MARQUEE_IMAGES.slice(0, 6)].map((img, i) => (
                <div key={i} className="mx-1.5">
                  <img src={img} alt="" className="w-[220px] h-[140px] object-cover rounded-lg" loading="lazy" />
                </div>
              ))}
            </Marquee>
            <Marquee speed={18} direction="right" gradient={false} className="mb-3">
              {[...MARQUEE_IMAGES.slice(4), ...MARQUEE_IMAGES.slice(0, 8)].map((img, i) => (
                <div key={i} className="mx-1.5">
                  <img src={img} alt="" className="w-[220px] h-[140px] object-cover rounded-lg" loading="lazy" />
                </div>
              ))}
            </Marquee>
            <Marquee speed={22} gradient={false}>
              {[...MARQUEE_IMAGES].reverse().concat(MARQUEE_IMAGES.slice(0, 6)).map((img, i) => (
                <div key={i} className="mx-1.5">
                  <img src={img} alt="" className="w-[220px] h-[140px] object-cover rounded-lg" loading="lazy" />
                </div>
              ))}
            </Marquee>
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/40 to-[#141414]/30" />
        </div>

        <div className="relative z-10 max-w-3xl mx-auto text-center px-6">
          <FadeIn>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#E63946]/10 border border-[#E63946]/20 mb-6">
              <Lock className="w-3.5 h-3.5 text-[#E63946]" />
              <span className="text-xs text-[#E63946] font-medium tracking-wide uppercase">Pro Agency Mode</span>
            </div>
          </FadeIn>

          <FadeIn delay={0.1}>
            <h2 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[68px] lg:text-[80px] lg:leading-[84px] font-black uppercase tracking-tight text-white mb-4" style={{ letterSpacing: "-0.02em", textShadow: "0 2px 40px rgba(0,0,0,0.5)" }}>
              Built for Scale
            </h2>
          </FadeIn>

          <FadeIn delay={0.2}>
            <p className="text-[16px] text-white/80 mb-8 leading-relaxed max-w-xl mx-auto" style={{ letterSpacing: "-0.4px" }}>
              6-stage modular pipeline. Vendor management. Approval gates. AI Project Manager. Revenue tracking.
              Everything an agency needs to produce at scale.
            </p>
          </FadeIn>

          <FadeIn delay={0.25}>
            <div className="flex flex-wrap justify-center gap-2 mb-8">
              {LOCKED_TEMPLATES.map((t, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.1] border border-white/[0.15] text-xs text-white/70">
                  <Lock className="w-2.5 h-2.5" /> {t}
                </span>
              ))}
            </div>
          </FadeIn>

          <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-20">
            <FadeIn delay={0.3}>
              <button onClick={() => user ? navigate("/agency") : login()}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors"
                data-testid="agency-cta"
                style={{ letterSpacing: "-0.4px" }}>
                Explore Agency Mode <ArrowRight className="w-4 h-4" />
              </button>
            </FadeIn>
          </div>
        </div>
      </section>

      {/* ─── THE PROCESS ─── */}
      <section id="process" className="py-24 px-6">
        <div className="max-w-[1400px] mx-auto">
          <FadeIn>
            <div className="text-center mb-16">
              <h2 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[68px] lg:text-[80px] lg:leading-[84px] font-black uppercase tracking-tight mb-4" style={{ letterSpacing: "-0.02em" }}>
                The Filmmaking Pipeline
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#141414b2] max-w-2xl mx-auto leading-relaxed" style={{ letterSpacing: "-0.4px" }}>
                We don't just generate videos. We apply the same rigorous filmmaking pipeline that agencies use —
                scripting, casting, storyboarding — then accelerate it with AI.
              </p>
            </div>
          </FadeIn>

          <div className="space-y-6 lg:space-y-0 lg:grid lg:grid-cols-3 lg:gap-4">
            {[
              {
                num: "01", title: "Script Generation", icon: Film,
                desc: "AI crafts conversion-optimized scripts. Choose your platform, tone, language, hook style. Toggle our Viral Formula to extract winning patterns from top-performing ads.",
                detail: "AI Script (50 credits) / Enhanced (100 credits) / Human Writer (from INR 1,999)",
                color: "#141414"
              },
              {
                num: "02", title: "Character Generation", icon: Users,
                desc: "Build hyper-realistic brand characters. Choose ethnicity, style, expression. Get 4 variations: Talking Head, Studio Portrait, Cinematic, Casual.",
                detail: "Realism (200 credits) / Hyperreal (300 credits) / 4 parallel generations",
                color: "#141414"
              },
              {
                num: "03", title: "Storyboard Maker", icon: LayoutGrid,
                desc: "From script to visual storyboard. Character-consistent, panel by panel. AI parses your script into shots, then generates each panel with your character.",
                detail: "3 panels (300) / 5 panels (500) / 8 panels (800 credits)",
                color: "#141414"
              },
            ].map((step, i) => (
              <FadeIn key={step.num} delay={i * 0.15}>
                <div className="group relative h-full">
                  <div className="relative h-full bg-[#f2f1ee] rounded-2xl p-8 hover:bg-[#eae9e5] transition-colors">
                    <div className="flex items-center gap-4 mb-5">
                      <span className="text-5xl font-black text-[#141414]/[0.06] uppercase">{step.num}</span>
                      <div>
                        <step.icon className="w-5 h-5 mb-1" style={{ color: step.color }} />
                        <h3 className="text-[18px] font-bold">{step.title}</h3>
                      </div>
                    </div>
                    <p className="text-sm text-[#141414b2] leading-relaxed mb-5" style={{ letterSpacing: "-0.4px" }}>{step.desc}</p>
                    <div className="text-xs text-[#141414]/40 border-t border-black/[0.06] pt-4" style={{ fontFamily: "'Inter', monospace" }}>{step.detail}</div>
                  </div>
                </div>
              </FadeIn>
            ))}
          </div>

          <FadeIn delay={0.3}>
            <div className="text-center mt-12">
              <button onClick={handleStart}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors"
                data-testid="process-cta"
                style={{ letterSpacing: "-0.4px" }}>
                Start Your Production <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ─── ROI CALCULATOR ─── */}
      <ROICalculator />

      {/* ─── NUMBERS ─── */}
      <section className="py-20 px-6">
        <div className="max-w-[1400px] mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {[
              { val: "50+", label: "Credits per script" },
              { val: "4x", label: "Character variations" },
              { val: "6", label: "Production stages" },
              { val: "<60s", label: "Script generation" },
            ].map((s, i) => (
              <FadeIn key={i} delay={i * 0.1}>
                <div>
                  <p className="text-[40px] sm:text-[52px] font-black tracking-tight mb-1">{s.val}</p>
                  <p className="text-xs text-[#141414b2] uppercase tracking-wider">{s.label}</p>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ─── FINAL CTA ─── */}
      <section className="py-24 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <FadeIn>
            <h2 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[68px] lg:text-[80px] lg:leading-[84px] font-black uppercase tracking-tight mb-5" style={{ letterSpacing: "-0.02em" }}>
              Ready to Direct?
            </h2>
          </FadeIn>
          <FadeIn delay={0.1}>
            <p className="text-[16px] sm:text-[18px] text-[#141414b2] mb-8 max-w-xl mx-auto leading-relaxed" style={{ letterSpacing: "-0.4px" }}>
              Stop outsourcing your creative. Start producing ads with the precision of a filmmaker
              and the speed of AI.
            </p>
          </FadeIn>
          <FadeIn delay={0.2}>
            <button onClick={handleStart}
              className="inline-flex items-center gap-2 px-10 py-4 rounded-full bg-[#E63946] text-white font-bold text-sm hover:bg-[#d62f3c] transition-colors"
              data-testid="final-cta"
              style={{ letterSpacing: "-0.4px" }}>
              Start Creating for Free <ArrowRight className="w-4 h-4" />
            </button>
          </FadeIn>
        </div>
      </section>

      {/* ─── FOOTER ─── */}
      <footer className="border-t border-black/[0.06] py-12 px-6">
        <div className="max-w-[1400px] mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-7 h-7 object-contain" />
            <span className="text-sm font-bold tracking-tight">The Best Cut</span>
          </div>
          <p className="text-xs text-[#141414]/40">&copy; {new Date().getFullYear()} The Best Cut. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href="/terms" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Terms</a>
            <a href="/privacy" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Privacy</a>
            <a href="/contact" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
