import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, Volume2, VolumeX } from "lucide-react";
import { api } from "../App";

export default function Templates() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mutedVideos, setMutedVideos] = useState({});
  const videoRefs = useRef({});

  // Local video files - same as landing page
  const templateVideos = {
    ugc_with_product: {
      url: "/videos/with_product.mp4?v=6"
    },
    ugc_without_product: {
      url: "/videos/without_product.mp4?v=6"
    }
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
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <button 
            onClick={() => navigate("/dashboard")}
            className="p-2 rounded-lg hover:bg-black/[0.06] transition-colors"
            data-testid="back-btn"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold">Select Template</h1>
            <p className="text-sm text-[#141414b2]">Choose a style for your video ad</p>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-10 px-6 max-w-7xl mx-auto">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          {templates.map((template, idx) => {
            const isLive = template.is_live;
            const videoData = templateVideos[template.template_id];
            const isMuted = mutedVideos[template.template_id] !== false;
            const isGenerator = !!template.route;
            const hasTemplateImage = !videoData;

            return (
              <div 
                key={template.template_id}
                className="card overflow-hidden relative animate-fade-up"
                style={{ animationDelay: `${idx * 0.1}s` }}
                data-testid={`template-${template.template_id}`}
              >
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
                        <div className="text-center">
                          <Lock className="w-10 h-10 text-[#141414]/20 mx-auto mb-2" />
                          <span className="text-[#141414]/50 font-semibold text-sm tracking-wide">Agency Access Only</span>
                        </div>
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
                      onClick={() => navigate(template.route || `/create/${template.template_id}`)}
                      className="btn-primary w-full text-sm py-3"
                      data-testid={`use-${template.template_id}`}
                    >
                      {isGenerator ? "Open Generator" : "Use This Template"}
                    </button>
                  ) : (
                    <button
                      disabled
                      className="btn-secondary w-full text-sm py-3 opacity-50 cursor-not-allowed"
                    >
                      Agency Access Only
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
