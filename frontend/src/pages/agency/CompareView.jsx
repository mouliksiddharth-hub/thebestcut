import { useState, useEffect } from "react";
import { ArrowLeft, Trophy, Play, FileText, Image, Film, CheckCircle2, Loader } from "lucide-react";

const STAGE_ROWS = [
  { key: "script", label: "Script", icon: FileText },
  { key: "storyboard", label: "Storyboard", icon: Image },
  { key: "production", label: "Video", icon: Film },
];

export default function CompareView({ projectId, onClose }) {
  const API = process.env.REACT_APP_BACKEND_URL;
  const [assignments, setAssignments] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [storyboards, setStoryboards] = useState([]);
  const [prodFiles, setProdFiles] = useState([]);
  const [winners, setWinners] = useState({});
  const [loading, setLoading] = useState(true);

  const vendors = [...new Set(assignments.map((a) => a.vendor_email))];

  useEffect(() => { fetchAll(); }, [projectId]);

  const fetchAll = async () => {
    try {
      const [aRes, sRes, sbRes, pRes] = await Promise.all([
        fetch(`${API}/api/agency/projects/${projectId}/assignments`, { credentials: "include" }),
        fetch(`${API}/api/agency/projects/${projectId}/scripts`, { credentials: "include" }),
        fetch(`${API}/api/agency/projects/${projectId}/storyboards`, { credentials: "include" }),
        fetch(`${API}/api/agency/projects/${projectId}/production/files`, { credentials: "include" }),
      ]);
      setAssignments(await aRes.json());
      setScripts(await sRes.json());
      setStoryboards(await sbRes.json());
      const pData = await pRes.json();
      setProdFiles(Array.isArray(pData) ? pData : []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const selectWinner = (stage, vendorEmail) => {
    setWinners((w) => ({ ...w, [stage]: vendorEmail }));
  };

  const getVendorContent = (vendorEmail, stage) => {
    if (stage === "script") {
      const s = scripts.find((sc) => sc.created_by_email === vendorEmail || sc.source === "ai_generated");
      if (s) return { type: "script", data: s };
      // Fallback: show latest script
      return scripts.length > 0 ? { type: "script", data: scripts[scripts.length - 1] } : null;
    }
    if (stage === "storyboard") {
      const sb = storyboards.find((s) => s.created_by_email === vendorEmail);
      if (sb) return { type: "storyboard", data: sb };
      return storyboards.length > 0 ? { type: "storyboard", data: storyboards[storyboards.length - 1] } : null;
    }
    if (stage === "production") {
      const pf = prodFiles.find((f) => f.uploaded_by_email === vendorEmail && f.file_type === "asset");
      if (pf) return { type: "video", data: pf };
      const anyVid = prodFiles.find((f) => f.file_type === "asset");
      return anyVid ? { type: "video", data: anyVid } : null;
    }
    return null;
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-20">
        <Loader className="w-6 h-6 animate-spin text-[#141414]/30" />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="compare-view">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="close-compare">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-lg font-bold">Compare Vendors</h2>
            <p className="text-xs text-[#141414b2]">Side-by-side comparison across all stages</p>
          </div>
        </div>
        {Object.keys(winners).length > 0 && (
          <button className="btn-primary text-sm px-5 py-2.5 flex items-center gap-2" data-testid="finalize-selection">
            <Trophy className="w-4 h-4" /> Finalize Selection ({Object.keys(winners).length} stages)
          </button>
        )}
      </div>

      {vendors.length === 0 ? (
        <div className="card p-12 text-center">
          <p className="text-[#141414b2]">No vendors assigned yet. Assign vendors to compare their work.</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          {/* Header row — vendor columns */}
          <div className="grid border-b border-black/[0.06]" style={{ gridTemplateColumns: `160px repeat(${vendors.length}, 1fr)` }}>
            <div className="p-3 bg-[#f2f1ee] text-xs font-bold uppercase tracking-wider text-[#141414]/50">Stage</div>
            {vendors.map((v) => (
              <div key={v} className="p-3 bg-[#f2f1ee] border-l border-black/[0.06]">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-[#8B5CF6]/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-[10px] font-bold text-[#8B5CF6]">{v[0].toUpperCase()}</span>
                  </div>
                  <div>
                    <p className="text-xs font-semibold">{v.split("@")[0]}</p>
                    <p className="text-[10px] text-[#141414]/40">{assignments.filter((a) => a.vendor_email === v).length} stages</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Content rows */}
          {STAGE_ROWS.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.key} className="grid border-b border-black/[0.06] last:border-b-0" style={{ gridTemplateColumns: `160px repeat(${vendors.length}, 1fr)` }}>
                {/* Row label */}
                <div className="p-4 flex items-start gap-2 bg-[#f8f8f6]">
                  <Icon className="w-4 h-4 text-[#141414]/40 mt-0.5" />
                  <span className="text-sm font-semibold">{row.label}</span>
                </div>

                {/* Vendor cells */}
                {vendors.map((v) => {
                  const content = getVendorContent(v, row.key);
                  const isWinner = winners[row.key] === v;

                  return (
                    <div key={v} className={`p-4 border-l border-black/[0.06] relative ${isWinner ? "bg-[#10B981]/5 ring-2 ring-inset ring-[#10B981]/20" : ""}`}>
                      {!content ? (
                        <p className="text-xs text-[#141414]/30 italic">No content</p>
                      ) : content.type === "script" ? (
                        <div>
                          <div className="bg-[#f2f1ee] rounded-lg p-3 max-h-[200px] overflow-y-auto mb-2">
                            <p className="text-xs text-[#141414]/70 leading-relaxed whitespace-pre-wrap">
                              {content.data.lines?.map((l) => l.text || l.dialogue || l.line).join("\n").slice(0, 500) || "Script content"}
                              {(content.data.lines?.map((l) => l.text || l.dialogue || l.line).join("\n") || "").length > 500 ? "..." : ""}
                            </p>
                          </div>
                          <p className="text-[10px] text-[#141414]/40">v{content.data.version} · {content.data.source}</p>
                        </div>
                      ) : content.type === "storyboard" ? (
                        <div>
                          {content.data.file_url ? (
                            <img src={`${API}${content.data.file_url}`} alt="Storyboard" className="w-full rounded-lg aspect-video object-cover mb-2" />
                          ) : content.data.scenes?.length > 0 ? (
                            <div className="grid grid-cols-3 gap-1 mb-2">
                              {content.data.scenes.slice(0, 6).map((sc, i) => (
                                <div key={i} className="aspect-square rounded bg-[#f2f1ee] flex items-center justify-center text-[9px] text-[#141414]/40 overflow-hidden">
                                  {sc.image_url ? <img src={`${API}${sc.image_url}`} alt="" className="w-full h-full object-cover" /> : `Scene ${i + 1}`}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="bg-[#f2f1ee] rounded-lg aspect-video flex items-center justify-center mb-2"><Image className="w-6 h-6 text-[#141414]/20" /></div>
                          )}
                          <p className="text-[10px] text-[#141414]/40">v{content.data.version} · {content.data.scenes?.length || 0} scenes</p>
                        </div>
                      ) : content.type === "video" ? (
                        <div>
                          {content.data.file_url ? (
                            <div className="relative rounded-lg overflow-hidden aspect-video bg-black mb-2">
                              <video src={`${API}${content.data.file_url}`} controls className="w-full h-full object-contain" preload="metadata" />
                            </div>
                          ) : (
                            <div className="bg-[#f2f1ee] rounded-lg aspect-video flex items-center justify-center mb-2"><Play className="w-6 h-6 text-[#141414]/20" /></div>
                          )}
                          <p className="text-[10px] text-[#141414]/40">{content.data.original_name || "Video"}</p>
                        </div>
                      ) : null}

                      {/* Select winner button */}
                      {content && (
                        <button
                          onClick={() => selectWinner(row.key, v)}
                          className={`mt-2 w-full text-xs py-1.5 rounded-lg font-medium transition-colors flex items-center justify-center gap-1 ${
                            isWinner
                              ? "bg-[#10B981] text-white"
                              : "bg-black/[0.04] text-[#141414b2] hover:bg-[#10B981]/10 hover:text-[#10B981]"
                          }`}
                          data-testid={`select-winner-${row.key}-${v}`}
                        >
                          {isWinner ? <><CheckCircle2 className="w-3 h-3" /> Selected</> : <><Trophy className="w-3 h-3" /> Select Winner</>}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
