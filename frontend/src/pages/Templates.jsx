import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Volume2, VolumeX } from "lucide-react";
import { api } from "../App";
import SiteNav from "../components/SiteNav";
import SiteFooter from "../components/SiteFooter";
import SEO from "../components/SEO";
import TemplateRequestModal from "../components/TemplateRequestModal";

/**
 * Group classification rules (matches Landing page):
 *  - SELF-SERVE    → Brand Awareness only           (user generates themselves)
 *  - DONE FOR YOU  → Skincare + Cinematic + Product Showcase (user requests, we deliver)
 *  - COMING SOON   → any template with is_live=false (was "Agency Access Only")
 *  - Generators (route set) → unlabeled, sit between DONE FOR YOU and COMING SOON
 */
const GROUPS = ["self_serve", "done_for_you", "tools", "coming_soon"];
const GROUP_LABELS = {
  self_serve: "Self-Serve",
  done_for_you: "Done For You",
  tools: "",
  coming_soon: "Coming Soon",
};
const DONE_FOR_YOU_IDS = new Set(["ugc_with_product", "cinematic_promo"]);
function classify(template) {
  if (template.template_id === "ugc_without_product") return "self_serve";
  if (template.category === "self_serve") return "self_serve";
  if (template.category === "done_for_you" || DONE_FOR_YOU_IDS.has(template.template_id)) return "done_for_you";
  if (template.route) return "tools";
  if (template.is_live === false) return "coming_soon";
  return "tools";
}

export default function Templates() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mutedVideos, setMutedVideos] = useState({});
  const [requestModal, setRequestModal] = useState(null); // { templateId, templateLabel } | null
  const videoRefs = useRef({});

  // Local video files - same as landing page
  const templateVideos = {
    ugc_with_product: { url: "/videos/with_product.mp4?v=6" },
    ugc_without_product: { url: "/videos/without_product.mp4?v=6" },
    cinematic_promo: { url: "/videos/cinematic_promo.mp4?v=2" },
    product_showcase: { url: "/videos/product_showcase.mp4?v=1" },
  };

  useEffect(() => {
    const fetchTemplates = async () => {
      try {
        const response = await api.get("/templates");
        setTemplates(response.data);
        // Initialize all videos as muted
        const initialMuted = {};
        response.data.forEach(t => {
          if (t.is_live) {
            initialMuted[t.template_id] = true;
          }
        });
        setMutedVideos(initialMuted);
      } catch (error) {
        console.error("Error fetching templates:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchTemplates();
  }, []);

  const toggleMute = (templateId) => {
    const video = videoRefs.current[templateId];
    if (video) {
      video.muted = !video.muted;
      setMutedVideos(prev => ({
        ...prev,
        [templateId]: video.muted
      }));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <SEO
          title="Templates — Self-Serve, Done-For-You and more"
          description="Browse video ad templates. Self-serve Brand Awareness, Done-For-You Skincare + Cinematic Promo, plus a roadmap of formats arriving soon."
          path="/templates"
        />
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <SEO
        title="Templates — Self-Serve, Done-For-You and more"
        description="Browse video ad templates. Self-serve Brand Awareness, Done-For-You Skincare + Cinematic Promo, plus a roadmap of formats arriving soon."
        path="/templates"
      />
      <SiteNav />

      <main className="pt-24 pb-10 px-6 max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold">Select a Template</h1>
          <p className="text-sm text-[#141414b2] mt-1">Choose a style for your video ad</p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          {(() => {
            // Stable sort by group rank; keep API order within each group.
            const groupRank = (t) => GROUPS.indexOf(classify(t));
            const sorted = [...templates].sort((a, b) => groupRank(a) - groupRank(b));
            // Track which group's first card we've already labeled
            const seen = new Set();
            return sorted.map((template, idx) => {
            const isLive = template.is_live;
            const videoData = templateVideos[template.template_id];
            const isMuted = mutedVideos[template.template_id] !== false;
            const isGenerator = !!template.route;
            const hasTemplateImage = !videoData;
            const group = classify(template);
            const groupLabel = GROUP_LABELS[group];
            const isFirstInGroup = groupLabel && !seen.has(group);
            if (isFirstInGroup) seen.add(group);
            const isRequestable = group === "done_for_you";
            const isComingSoon = group === "coming_soon";

            return (
              <div 
                key={template.template_id}
                className="animate-fade-up"
                style={{ animationDelay: `${idx * 0.05}s` }}
                data-testid={`template-${template.template_id}`}
              >
                {/* Group label slot — only the first card in each group renders text. Others keep height so cards align. */}
                <p
                  className="h-4 mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#141414]/35"
                  data-testid={isFirstInGroup ? `group-label-${group}` : undefined}
                >
                  {isFirstInGroup ? groupLabel : "\u00A0"}
                </p>
                <div className="card overflow-hidden relative">
                  <div className="aspect-[9/16] relative bg-[#f2f1ee] overflow-hidden">
                  {isLive && videoData ? (
                    <>
                      <video
                        ref={el => videoRefs.current[template.template_id] = el}
                        className="w-full h-full object-cover"
                        autoPlay loop muted playsInline preload="auto"
                        onLoadedData={(e) => { e.target.play().catch(() => {}); }}
                        onError={(e) => { console.log('Video error:', template.template_id, e); }}
                      >
                        <source src={videoData.url} type="video/mp4" />
                      </video>
                      <button
                        onClick={(e) => { e.stopPropagation(); toggleMute(template.template_id); }}
                        className="absolute bottom-4 right-4 w-10 h-10 bg-black/60 backdrop-blur-sm rounded-full flex items-center justify-center hover:bg-black/80 transition-colors z-10"
                        data-testid={`mute-toggle-${template.template_id}`}
                      >
                        {isMuted ? <VolumeX className="w-5 h-5 text-white" /> : <Volume2 className="w-5 h-5 text-white" />}
                      </button>
                      <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />
                    </>
                  ) : isLive && hasTemplateImage ? (
                    <img src={`/templates/${template.template_id}.png`} alt={template.name}
                      className="w-full h-full object-cover" loading="lazy" />
                  ) : (
                    <div className="w-full h-full relative">
                      <img src={`/templates/${template.template_id}.png`} alt={template.name}
                        className="absolute inset-0 w-full h-full object-cover"
                        loading="lazy"
                        style={{ filter: "blur(6px) brightness(0.9)", transform: "scale(1.1)" }} />
                      <div className="absolute inset-0 bg-white/30 flex items-center justify-center z-10">
                        <span
                          className="text-[11px] font-bold uppercase tracking-[0.14em] px-3.5 py-1.5 rounded-full bg-white/85 text-[#141414]/70 backdrop-blur-sm"
                          data-testid={`coming-soon-badge-${template.template_id}`}
                        >
                          Coming Soon
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Info box at bottom */}
                <div className="p-5 bg-[#f2f1ee]">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <h3 className="text-lg font-bold">{template.name}</h3>
                    {template.duration_locked && template.duration_seconds && (
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#E63946]/10 text-[#E63946]"
                        data-testid={`duration-badge-${template.template_id}`}
                        title="This template renders at a fixed duration"
                      >
                        ~{template.duration_seconds}s · fixed
                      </span>
                    )}
                  </div>
                  <p className="text-[#141414b2] text-sm mb-2 line-clamp-2">{template.description}</p>
                  <p className="text-xs text-[#141414b2] mb-4">
                    Best for: {template.best_for}
                    {template.duration_seconds
                      ? ` · ~${template.duration_seconds}s output${template.duration_locked ? " (fixed)" : ""}`
                      : " · Up to 15 seconds"}
                    {template.credits_cost ? ` · ${template.credits_cost.toLocaleString()} credits` : ""}
                  </p>

                  {isLive ? (
                    <button
                      onClick={() => {
                        if (isRequestable) {
                          setRequestModal({ templateId: template.template_id, templateLabel: template.name });
                        } else {
                          navigate(template.route || `/create/${template.template_id}`);
                        }
                      }}
                      className="btn-primary w-full text-sm py-3"
                      data-testid={isRequestable ? `request-${template.template_id}` : `use-${template.template_id}`}
                    >
                      {isRequestable ? "Request This" : isGenerator ? "Open Generator" : "Use This Template"}
                    </button>
                  ) : (
                    <button
                      disabled
                      className="btn-secondary w-full text-sm py-3 opacity-50 cursor-not-allowed"
                      data-testid={`coming-soon-${template.template_id}`}
                    >
                      Coming Soon
                    </button>
                  )}
                </div>
                </div>
              </div>
            );
            });
          })()}
        </div>
      </main>

      <TemplateRequestModal
        open={!!requestModal}
        onClose={() => setRequestModal(null)}
        templateId={requestModal?.templateId}
        templateLabel={requestModal?.templateLabel}
        source="templates_page"
      />
      <SiteFooter />
    </div>
  );
}
