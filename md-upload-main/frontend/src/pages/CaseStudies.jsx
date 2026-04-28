import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, TrendingUp, Clock, Zap, BarChart3 } from "lucide-react";

const CASE_STUDIES = [
  {
    category: "E-commerce & D2C",
    color: "#E63946",
    title: "How a Skincare Brand Scaled from 2 to 40 Video Ads Per Month",
    industry: "Beauty & Personal Care",
    challenge: "A fast-growing Indian skincare brand was spending INR 15,000 per video ad with freelance editors. With 2 new product launches per month, they needed 20+ ad variations but could only afford 2. Their creative bottleneck was killing their ROAS on Meta and Instagram.",
    solution: "They switched to The Best Cut for all ad creative production. Using the Script Generator with Viral Formula enabled, they produced platform-specific scripts for Instagram Reels, YouTube Shorts, and Facebook. The Character Generator created 4 brand ambassador variations — young professional, college student, working mom, and fitness enthusiast — allowing them to A/B test audience segments.",
    results: [
      { metric: "40", label: "Ad creatives/month", sub: "up from 2" },
      { metric: "97%", label: "Cost reduction", sub: "INR 450 → INR 15 per ad" },
      { metric: "3.2x", label: "ROAS improvement", sub: "across Meta campaigns" },
      { metric: "< 2 hrs", label: "Production time", sub: "per batch of 10 ads" },
    ],
    quote: "We went from begging one editor for 2 videos a month to producing 40 variations ourselves. Our Meta ROAS tripled because we could finally test what actually works.",
    quoteRole: "Head of Growth",
  },
  {
    category: "App Marketing",
    color: "#3B82F6",
    title: "A Fintech App Cut Install Costs by 60% with AI Video Ads",
    industry: "Financial Technology",
    challenge: "A personal finance app was running static image ads on Instagram and YouTube. Their cost per install was INR 180 and climbing. They had no video creative capability — their 4-person marketing team had zero video editing skills.",
    solution: "Using The Best Cut's Script Generator, they created 30-second explainer scripts highlighting pain points (tracking expenses, saving goals, EMI management). The Character Generator produced relatable Indian characters across age groups. They batch-produced 15 ad variations per week targeting different user segments.",
    results: [
      { metric: "60%", label: "Lower CPI", sub: "INR 180 → INR 72" },
      { metric: "15", label: "Ad variations/week", sub: "zero video team" },
      { metric: "4.1x", label: "Click-through rate", sub: "vs static image ads" },
      { metric: "0", label: "Video editors hired", sub: "fully self-serve" },
    ],
    quote: "We had no video team and no budget for one. The Best Cut let our marketing manager produce better video ads than agencies were pitching us at 50x the cost.",
    quoteRole: "Co-Founder & CMO",
  },
  {
    category: "Social Media Ads",
    color: "#F59E0B",
    title: "A Fashion Label Went Viral on Reels with AI-Generated UGC",
    industry: "Fashion & Lifestyle",
    challenge: "A streetwear brand wanted to scale their Instagram Reels presence but couldn't afford influencer partnerships at INR 50,000-200,000 per post. Their in-house content felt too polished and corporate — it wasn't getting engagement on Reels or TikTok where raw, authentic UGC performs best.",
    solution: "They used The Best Cut's UGC templates with the Character Generator to create authentic-looking creator-style faces. Scripts were generated with the 'Playful' tone and 'Curiosity Gap' hook style. The Viral Formula toggle was used to analyze top-performing fashion Reels and replicate winning patterns. They produced 8 unique Reels per week.",
    results: [
      { metric: "8", label: "Reels per week", sub: "consistent output" },
      { metric: "12x", label: "Engagement rate", sub: "vs branded content" },
      { metric: "INR 200", label: "Cost per Reel", sub: "vs INR 75,000 influencer" },
      { metric: "2.3M", label: "Total views", sub: "in first 60 days" },
    ],
    quote: "Our Reels finally feel native to the platform. The AI characters look like real creators, not stock photos. We got 2.3 million views in 2 months — something we couldn't achieve with influencers.",
    quoteRole: "Brand Manager",
  },
  {
    category: "Agencies & Studios",
    color: "#8B5CF6",
    title: "A Creative Agency 10x'd Client Output Without Hiring",
    industry: "Advertising & Creative Services",
    challenge: "A 12-person creative agency was turning away clients because they couldn't scale production. Each campaign took 2-3 weeks across briefing, scripting, casting, storyboarding, production, and client revisions. They were losing pitches to larger agencies who could promise faster turnaround.",
    solution: "They adopted The Best Cut's Agency Mode as their production backbone. The 6-stage pipeline (Brief → Script → Character → Storyboard → Production → Delivery) with vendor management, approval gates, and client feedback mode replaced their chaotic email-and-WhatsApp workflow. Multiple vendors were assigned per project and their work compared side-by-side. The AI Project Manager automated status updates and deadline tracking.",
    results: [
      { metric: "10x", label: "Client capacity", sub: "same 12-person team" },
      { metric: "3 days", label: "Campaign turnaround", sub: "down from 2-3 weeks" },
      { metric: "100%", label: "Client retention", sub: "no churn in 6 months" },
      { metric: "INR 4.2L", label: "Monthly revenue increase", sub: "from new clients" },
    ],
    quote: "Agency Mode isn't just a tool — it's our entire operating system now. We onboard clients, assign vendors, manage approvals, and deliver final cuts all in one place. We went from 8 clients to 35 without hiring a single person.",
    quoteRole: "Founding Partner",
  },
  {
    category: "Multi-language",
    color: "#10B981",
    title: "A Health & Wellness Brand Launched in 4 Markets Simultaneously",
    industry: "Health & Wellness",
    challenge: "An ayurvedic wellness brand wanted to expand from Hindi-speaking markets to South India, the Middle East, and Southeast Asia. Traditional localization meant re-shooting everything — new scripts, new talent, new production. Budget estimate: INR 25 lakh per market.",
    solution: "Using The Best Cut, they generated scripts in Hindi, Tamil, Arabic, and English from a single brief. The Character Generator created ethnically appropriate brand faces for each market. Storyboards were adapted with region-specific visual cues. All 4 market campaigns were produced in parallel over a single weekend.",
    results: [
      { metric: "4", label: "Markets launched", sub: "simultaneously" },
      { metric: "92%", label: "Cost reduction", sub: "vs traditional localization" },
      { metric: "1 weekend", label: "Total production time", sub: "for all 4 markets" },
      { metric: "INR 2L", label: "Total spend", sub: "vs INR 1 Cr traditional" },
    ],
    quote: "We launched in Tamil Nadu, Dubai, and Singapore in the same weekend we would have spent just briefing a traditional agency for one market. The AI maintained our brand voice perfectly across languages.",
    quoteRole: "VP International Expansion",
  },
];

export default function CaseStudies() {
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
            Case Studies
          </h1>
          <p className="text-[18px] text-[#141414b2] max-w-2xl mb-16" style={{ letterSpacing: "-0.4px" }}>
            Real results from teams using AI-powered video production. No brand names — just numbers that speak.
          </p>

          <div className="space-y-20">
            {CASE_STUDIES.map((cs, idx) => (
              <article key={idx} data-testid={`case-study-${idx}`}>
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-xs px-2.5 py-1 rounded-full font-semibold" style={{ background: `${cs.color}15`, color: cs.color }}>{cs.category}</span>
                  <span className="text-xs text-[#141414]/40">{cs.industry}</span>
                </div>

                <h2 className="text-2xl sm:text-3xl font-bold leading-tight mb-6">{cs.title}</h2>

                <div className="space-y-6">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#141414]/40 mb-2">The Challenge</h3>
                    <p className="text-[15px] text-[#141414b2] leading-relaxed">{cs.challenge}</p>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#141414]/40 mb-2">The Solution</h3>
                    <p className="text-[15px] text-[#141414b2] leading-relaxed">{cs.solution}</p>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#141414]/40 mb-3">Results</h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {cs.results.map((r, i) => (
                        <div key={i} className="bg-[#f2f1ee] rounded-xl p-4 text-center">
                          <p className="text-2xl font-black" style={{ color: cs.color }}>{r.metric}</p>
                          <p className="text-xs font-semibold text-[#141414] mt-1">{r.label}</p>
                          <p className="text-[10px] text-[#141414]/40 mt-0.5">{r.sub}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-l-2 pl-5 py-2" style={{ borderColor: cs.color }}>
                    <p className="text-[15px] text-[#141414] leading-relaxed italic">"{cs.quote}"</p>
                    <p className="text-xs text-[#141414]/40 mt-2 font-medium">— {cs.quoteRole}</p>
                  </div>
                </div>

                {idx < CASE_STUDIES.length - 1 && <hr className="mt-16 border-black/[0.06]" />}
              </article>
            ))}
          </div>

          <div className="text-center mt-20">
            <h3 className="text-2xl font-bold mb-3">Ready to Write Your Own Case Study?</h3>
            <p className="text-sm text-[#141414b2] mb-6">Join the teams producing better ads, faster, for less.</p>
            <button onClick={() => navigate("/dashboard")} className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors" style={{ letterSpacing: "-0.4px" }}>
              Start Creating <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
