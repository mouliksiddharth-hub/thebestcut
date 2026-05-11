import { useState, useEffect, useRef } from "react";
import {
  Clock, CheckCircle2, Upload, Sparkles, MessageSquare, Lock,
  FileText, Film, Image, ChevronDown, ChevronUp, Star
} from "lucide-react";

const STAGE_COLORS = {
  brief: "#3B82F6", character: "#8B5CF6", storyboard: "#F59E0B",
  script: "#10B981", production: "#E63946", delivery: "#06B6D4"
};

const STAGE_ORDER = ["brief", "script", "character", "storyboard", "production", "delivery"];

const TYPE_ICONS = {
  project_created: Star,
  stage_approved: CheckCircle2,
  brief_parsed: Sparkles,
  upload: Upload,
  generation: Sparkles,
  comment: MessageSquare,
  review: MessageSquare,
};

function formatDate(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

export default function TimelineView({ projectId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedStage, setExpandedStage] = useState(null);
  const [hoveredEvent, setHoveredEvent] = useState(null);
  const scrollRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchTimeline(); }, [projectId]);

  const fetchTimeline = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/timeline`, { credentials: "include" });
      setData(await res.json());
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  if (loading) return <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>;
  if (!data) return null;

  const { events, project } = data;
  const stages = project.stages || {};

  // Group events by stage
  const stageEvents = {};
  STAGE_ORDER.forEach(s => { stageEvents[s] = []; });
  events.forEach(e => {
    if (stageEvents[e.stage]) stageEvents[e.stage].push(e);
  });

  // Calculate timeline bounds
  const timestamps = events.filter(e => e.timestamp).map(e => new Date(e.timestamp).getTime());
  const minTs = timestamps.length ? Math.min(...timestamps) : Date.now();
  const maxTs = timestamps.length ? Math.max(...timestamps) : Date.now();
  const range = Math.max(maxTs - minTs, 60000); // at least 1 minute

  // Group events into date buckets for the header
  const dateBuckets = {};
  events.forEach(e => {
    if (!e.timestamp) return;
    const day = formatDate(e.timestamp);
    if (!dateBuckets[day]) dateBuckets[day] = { label: day, ts: new Date(e.timestamp).getTime() };
  });
  const sortedDates = Object.values(dateBuckets).sort((a, b) => a.ts - b.ts);

  const getPosition = (ts) => {
    if (!ts) return 0;
    const t = new Date(ts).getTime();
    return ((t - minTs) / range) * 100;
  };

  // Stage summary stats
  const getStageSummary = (stageName) => {
    const evts = stageEvents[stageName];
    const sd = stages[stageName] || {};
    const uploads = evts.filter(e => e.type === "upload").length;
    const aiOps = evts.filter(e => e.type === "generation" || e.type === "brief_parsed").length;
    const comments = evts.filter(e => e.type === "comment" || e.type === "review").length;
    const locked = evts.filter(e => e.locked).length;
    return { total: evts.length, uploads, aiOps, comments, locked, approved: sd.approved };
  };

  return (
    <div className="space-y-2" data-testid="timeline-view">
      {/* Timeline Header — Date markers */}
      <div className="card px-5 py-3">
        <div className="flex items-center gap-3 mb-2">
          <Clock className="w-4 h-4 text-[#141414b2]" />
          <span className="text-xs text-[#141414b2] font-medium">Project Timeline</span>
          <span className="text-xs text-[#555]">{events.length} events across {STAGE_ORDER.filter(s => stageEvents[s].length > 0).length} stages</span>
        </div>
        <div className="relative h-6 bg-white rounded-full overflow-hidden">
          {/* Date markers */}
          {sortedDates.map((d, i) => (
            <div key={i} className="absolute top-0 h-full flex items-center" style={{ left: `${getPosition(new Date(d.ts).toISOString())}%` }}>
              <div className="w-px h-full bg-black/[0.06]"></div>
              <span className="text-[9px] text-[#555] ml-1 whitespace-nowrap">{d.label}</span>
            </div>
          ))}
          {/* Current position marker */}
          <div
            className="absolute top-0 h-full w-0.5 bg-white/40"
            style={{ left: `${Math.min(getPosition(new Date().toISOString()), 100)}%` }}
          />
        </div>
      </div>

      {/* Stage Tracks — Premiere Pro style */}
      {STAGE_ORDER.map(stageName => {
        const stageEvts = stageEvents[stageName];
        const color = STAGE_COLORS[stageName];
        const sd = stages[stageName] || {};
        const summary = getStageSummary(stageName);
        const isExpanded = expandedStage === stageName;
        const isActive = project.current_stage === stageName;

        return (
          <div
            key={stageName}
            className={`card overflow-hidden transition-all ${isActive ? "ring-1" : ""}`}
            style={{ borderColor: isActive ? `${color}40` : undefined, ringColor: isActive ? `${color}50` : undefined }}
            data-testid={`timeline-track-${stageName}`}
          >
            {/* Track Header */}
            <button
              onClick={() => setExpandedStage(isExpanded ? null : stageName)}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/[0.02] transition-colors"
            >
              {/* Stage label */}
              <div className="w-28 flex items-center gap-2 flex-shrink-0">
                <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
                <span className="text-sm font-medium truncate" style={{ color }}>{stageName.charAt(0).toUpperCase() + stageName.slice(1)}</span>
              </div>

              {/* Mini timeline bar */}
              <div className="flex-1 relative h-8 bg-white rounded-lg overflow-hidden">
                {/* Stage duration block */}
                {stageEvts.length > 0 && (() => {
                  const firstTs = stageEvts[0]?.timestamp;
                  const lastTs = stageEvts[stageEvts.length - 1]?.timestamp;
                  const left = getPosition(firstTs);
                  const right = getPosition(lastTs);
                  const width = Math.max(right - left, 2);
                  return (
                    <div
                      className="absolute top-1 bottom-1 rounded-md transition-all"
                      style={{
                        left: `${left}%`,
                        width: `${width}%`,
                        background: `${color}15`,
                        borderLeft: `2px solid ${color}`,
                      }}
                    />
                  );
                })()}

                {/* Event dots */}
                {stageEvts.map((evt, i) => {
                  const pos = getPosition(evt.timestamp);
                  const Icon = TYPE_ICONS[evt.type] || Clock;
                  const isApproval = evt.type === "stage_approved";
                  const isLocked = evt.locked;
                  return (
                    <div
                      key={i}
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 cursor-pointer"
                      style={{ left: `${pos}%` }}
                      onMouseEnter={() => setHoveredEvent(`${stageName}-${i}`)}
                      onMouseLeave={() => setHoveredEvent(null)}
                    >
                      <div
                        className={`w-4 h-4 rounded-full flex items-center justify-center transition-transform ${
                          hoveredEvent === `${stageName}-${i}` ? "scale-150" : ""
                        }`}
                        style={{
                          background: isApproval ? "#10B981" : isLocked ? "#F59E0B" : `${color}40`,
                          border: `1.5px solid ${isApproval ? "#10B981" : isLocked ? "#F59E0B" : color}`
                        }}
                      >
                        {isApproval ? (
                          <CheckCircle2 className="w-2.5 h-2.5 text-white" />
                        ) : isLocked ? (
                          <Lock className="w-2 h-2 text-white" />
                        ) : (
                          <Icon className="w-2 h-2" style={{ color }} />
                        )}
                      </div>

                      {/* Tooltip */}
                      {hoveredEvent === `${stageName}-${i}` && (
                        <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-[#f2f1ee] border border-black/[0.06] rounded-lg px-3 py-2 text-xs whitespace-nowrap z-50 shadow-xl pointer-events-none">
                          <p className="font-medium text-white">{evt.title}</p>
                          {evt.detail && <p className="text-[#141414b2] mt-0.5 max-w-xs truncate">{evt.detail}</p>}
                          <p className="text-[#555] mt-0.5">{formatTime(evt.timestamp)}{evt.actor_name ? ` · ${evt.actor_name}` : ""}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Summary badges */}
              <div className="flex items-center gap-2 flex-shrink-0">
                {summary.uploads > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/[0.04] text-[#141414b2]">
                    {summary.uploads} upload{summary.uploads > 1 ? "s" : ""}
                  </span>
                )}
                {summary.aiOps > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#8B5CF6]/10 text-[#8B5CF6]">
                    {summary.aiOps} AI
                  </span>
                )}
                {summary.comments > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F59E0B]/10 text-[#F59E0B]">
                    {summary.comments} comment{summary.comments > 1 ? "s" : ""}
                  </span>
                )}
                {sd.approved && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                )}
                {isExpanded ? <ChevronUp className="w-4 h-4 text-[#555]" /> : <ChevronDown className="w-4 h-4 text-[#555]" />}
              </div>
            </button>

            {/* Expanded event list */}
            {isExpanded && (
              <div className="border-t border-black/[0.06] px-4 py-3 max-h-64 overflow-y-auto" data-testid={`timeline-events-${stageName}`}>
                {stageEvts.length === 0 ? (
                  <p className="text-xs text-[#555] text-center py-3">No activity yet</p>
                ) : (
                  <div className="space-y-1">
                    {stageEvts.map((evt, i) => {
                      const Icon = TYPE_ICONS[evt.type] || Clock;
                      return (
                        <div key={i} className="flex items-start gap-3 py-1.5 group/evt hover:bg-white/[0.02] rounded-lg px-2 -mx-2 transition-colors">
                          <div className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
                            style={{ background: `${color}15` }}>
                            <Icon className="w-3 h-3" style={{ color }} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-white">{evt.title}</span>
                              {evt.locked && <Lock className="w-2.5 h-2.5 text-[#F59E0B]" />}
                            </div>
                            {evt.detail && <p className="text-xs text-[#141414b2] truncate">{evt.detail}</p>}
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-[10px] text-[#555]">{formatTime(evt.timestamp)}</p>
                            {evt.actor_name && <p className="text-[10px] text-[#555]">{evt.actor_name}</p>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
