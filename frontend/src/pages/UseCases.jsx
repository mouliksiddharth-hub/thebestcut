import { useNavigate } from "react-router-dom";
import { ArrowLeft, ShoppingBag, Smartphone, Megaphone, Building2, Globe, ArrowRight } from "lucide-react";

const USE_CASES = [
  {
    icon: ShoppingBag, title: "E-commerce & D2C", color: "#E63946",
    hero: "Product ads that convert browsers into buyers.",
    points: [
      "Generate UGC-style video ads featuring AI characters holding your product",
      "Script hooks optimized for scroll-stopping — tested across 10,000+ ad formats",
      "Auto-generate 4 character variations per product for A/B testing",
      "Storyboard entire campaigns from a single product brief",
      "Produce platform-specific formats: 9:16 for Reels, 1:1 for Feed, 16:9 for YouTube",
    ],
    result: "Brands using The Best Cut produce 20x more ad creatives per month at 97% lower cost than traditional agencies.",
  },
  {
    icon: Smartphone, title: "App Marketing", color: "#3B82F6",
    hero: "Drive installs and engagement with AI-crafted video campaigns.",
    points: [
      "Create app demo walkthroughs with AI narration and screen recordings",
      "Generate testimonial-style ads with realistic AI characters praising your app",
      "Script emotional hooks targeting pain points your app solves",
      "Produce localized versions across 6+ languages from a single script",
      "A/B test multiple character styles — casual, professional, influencer",
    ],
    result: "App marketers see 3-5x improvement in install rates when switching from static to AI video ads.",
  },
  {
    icon: Megaphone, title: "Social Media Ads", color: "#F59E0B",
    hero: "Native-feeling ads for Instagram, TikTok, YouTube, and Facebook.",
    points: [
      "AI scripts built around platform-specific best practices and trends",
      "Hook styles optimized per platform — curiosity gaps for TikTok, bold statements for Reels",
      "Character AI generates creator-style faces that feel authentic, not corporate",
      "Viral Formula toggle analyzes top-performing ads and replicates winning patterns",
      "Batch-produce 10+ variations from one brief for multivariate testing",
    ],
    result: "Social-first brands cut creative turnaround from 2 weeks to under 24 hours.",
  },
  {
    icon: Building2, title: "Agencies & Studios", color: "#8B5CF6",
    hero: "Scale production 10x without scaling headcount.",
    points: [
      "Agency Mode: 6-stage modular pipeline with vendor management and approval gates",
      "Assign multiple vendors per project, compare their work side-by-side",
      "Client feedback mode — clients comment and approve without editing access",
      "Template Marketplace — create, reuse, and sell proven ad templates",
      "Revenue tracking, project timelines, and AI Project Manager for oversight",
    ],
    result: "Agencies handle 10x the client load with the same team size using The Best Cut's pipeline.",
  },
  {
    icon: Globe, title: "Multi-language Campaigns", color: "#10B981",
    hero: "Localize ads across markets without re-shooting.",
    points: [
      "Generate scripts in English, Hindi, Spanish, French, Arabic, and Portuguese",
      "AI maintains cultural nuance and idiom accuracy per language",
      "Same character, different language — consistent brand face globally",
      "Storyboards auto-adapt text overlays for RTL and LTR scripts",
      "One brief, six markets — produce localized campaigns in parallel",
    ],
    result: "Global brands reduce localization costs by 90% and launch in new markets within days, not months.",
  },
];

export default function UseCases() {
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
            Use Cases
          </h1>
          <p className="text-[18px] text-[#141414b2] max-w-2xl mb-16" style={{ letterSpacing: "-0.4px" }}>
            From solo D2C brands to global agencies — see how teams use AI video production to scale their creative output.
          </p>

          <div className="space-y-16">
            {USE_CASES.map((uc) => {
              const Icon = uc.icon;
              return (
                <div key={uc.title} className="group" data-testid={`use-case-${uc.title.toLowerCase().replace(/\s/g, "-")}`}>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${uc.color}15` }}>
                      <Icon className="w-5 h-5" style={{ color: uc.color }} />
                    </div>
                    <h2 className="text-2xl font-bold">{uc.title}</h2>
                  </div>
                  <p className="text-[18px] text-[#141414] font-medium mb-6" style={{ letterSpacing: "-0.4px" }}>{uc.hero}</p>
                  <ul className="space-y-3 mb-6">
                    {uc.points.map((p, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <div className="w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0" style={{ background: uc.color }} />
                        <span className="text-[15px] text-[#141414b2] leading-relaxed">{p}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="p-4 rounded-xl bg-[#f2f1ee]">
                    <p className="text-sm text-[#141414]/70 leading-relaxed"><strong>Result:</strong> {uc.result}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="text-center mt-20">
            <button onClick={() => navigate("/dashboard")} className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors" style={{ letterSpacing: "-0.4px" }}>
              Start Creating <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
