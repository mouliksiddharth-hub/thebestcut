import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAgency } from "./AgencyLayout";
import {
  FolderKanban, Users, UserCheck, TrendingUp,
  ChevronRight, Clock, CheckCircle2, AlertCircle
} from "lucide-react";

const STAGE_LABELS = {
  brief: "Brief",
  script: "Script",
  character: "Character",
  storyboard: "Storyboard",
  production: "Production",
  delivery: "Delivery"
};

const STAGE_COLORS = {
  brief: "#3B82F6",
  character: "#8B5CF6",
  storyboard: "#F59E0B",
  script: "#10B981",
  production: "#E63946",
  delivery: "#06B6D4"
};

export default function AgencyDashboard() {
  const { agency } = useAgency();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => {
    fetchDashboard();
  }, []);

  const fetchDashboard = async () => {
    try {
      const res = await fetch(`${API}/api/agency/dashboard`, { credentials: "include" });
      const data = await res.json();
      setDashboard(data);
    } catch (err) {
      console.error("Dashboard fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>;
  }

  if (!dashboard) return null;

  const { stats, recent_projects } = dashboard;

  return (
    <div className="max-w-7xl mx-auto space-y-8" data-testid="agency-dashboard">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-[#141414b2] text-sm mt-1">Overview of your agency pipeline</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Active Projects", value: stats.active_projects, icon: FolderKanban, color: "#E63946" },
          { label: "Completed", value: stats.completed_projects, icon: CheckCircle2, color: "#10B981" },
          { label: "Clients", value: stats.clients, icon: Users, color: "#3B82F6" },
          { label: "Vendors", value: stats.vendors, icon: UserCheck, color: "#8B5CF6" },
        ].map(stat => (
          <div key={stat.label} className="card p-5" data-testid={`stat-${stat.label.toLowerCase().replace(" ", "-")}`}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-[#141414b2] text-sm">{stat.label}</span>
              <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: `${stat.color}15` }}>
                <stat.icon className="w-5 h-5" style={{ color: stat.color }} />
              </div>
            </div>
            <p className="text-3xl font-bold">{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Pipeline Distribution */}
      <div className="card p-6">
        <h2 className="font-bold mb-4">Pipeline Distribution</h2>
        <div className="grid grid-cols-6 gap-2">
          {Object.entries(STAGE_LABELS).map(([key, label]) => (
            <div key={key} className="text-center">
              <div
                className="h-16 rounded-lg flex items-center justify-center mb-2 transition-all"
                style={{
                  background: `${STAGE_COLORS[key]}15`,
                  border: `1px solid ${STAGE_COLORS[key]}30`
                }}
              >
                <span className="text-2xl font-bold" style={{ color: STAGE_COLORS[key] }}>
                  {stats.stage_counts?.[key] || 0}
                </span>
              </div>
              <p className="text-xs text-[#141414b2]">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Projects */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold">Recent Projects</h2>
          <Link to="/agency/projects" className="text-[#E63946] text-sm hover:underline flex items-center gap-1">
            View All <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        {recent_projects?.length === 0 ? (
          <div className="text-center py-12">
            <FolderKanban className="w-12 h-12 text-[#141414b2] mx-auto mb-3" />
            <p className="text-[#141414b2] mb-4">No projects yet</p>
            <Link to="/agency/projects/new" className="btn-primary text-sm px-6 py-2">
              Create First Project
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {recent_projects.map(project => (
              <Link
                key={project.project_id}
                to={`/agency/projects/${project.project_id}`}
                className="flex items-center justify-between p-4 rounded-lg hover:bg-black/[0.04] transition-colors group"
                data-testid={`project-${project.project_id}`}
              >
                <div className="flex items-center gap-4">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center"
                    style={{ background: `${STAGE_COLORS[project.current_stage]}15` }}
                  >
                    <FolderKanban className="w-5 h-5" style={{ color: STAGE_COLORS[project.current_stage] }} />
                  </div>
                  <div>
                    <p className="font-medium group-hover:text-[#141414] transition-colors">{project.name}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {project.client_name && (
                        <span className="text-xs text-[#141414b2]">{project.client_name}</span>
                      )}
                      <span
                        className="text-xs px-2 py-0.5 rounded-full font-medium"
                        style={{
                          background: `${STAGE_COLORS[project.current_stage]}20`,
                          color: STAGE_COLORS[project.current_stage]
                        }}
                      >
                        {STAGE_LABELS[project.current_stage]}
                      </span>
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-[#141414b2] group-hover:text-[#141414] transition-colors" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
