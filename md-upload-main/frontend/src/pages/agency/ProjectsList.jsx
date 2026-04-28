import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAgency } from "./AgencyLayout";
import { Plus, FolderKanban, ChevronRight, Search } from "lucide-react";

const STAGE_LABELS = {
  brief: "Brief", character: "Character", storyboard: "Storyboard",
  script: "Script", production: "Production", delivery: "Delivery"
};

const STAGE_COLORS = {
  brief: "#3B82F6", character: "#8B5CF6", storyboard: "#F59E0B",
  script: "#10B981", production: "#E63946", delivery: "#06B6D4"
};

const STAGES = ["brief", "script", "character", "storyboard", "production", "delivery"];

export default function ProjectsList() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("kanban");
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchProjects(); }, []);

  const fetchProjects = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects`, { credentials: "include" });
      setProjects(await res.json());
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const filtered = projects.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.client_name?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>;

  return (
    <div className="max-w-7xl mx-auto space-y-6" data-testid="projects-list">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Projects</h1>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#141414b2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="input-field py-2 text-sm w-60"
              style={{ paddingLeft: "2.5rem" }}
              data-testid="search-projects"
            />
          </div>
          <div className="flex rounded-lg border border-black/[0.06] overflow-hidden">
            <button
              onClick={() => setViewMode("kanban")}
              className={`px-3 py-1.5 text-xs ${viewMode === "kanban" ? "bg-[#E63946] text-white" : "text-[#141414b2]"}`}
            >Kanban</button>
            <button
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 text-xs ${viewMode === "list" ? "bg-[#E63946] text-white" : "text-[#141414b2]"}`}
            >List</button>
          </div>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="card p-16 text-center">
          <FolderKanban className="w-16 h-16 text-[#141414b2] mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">No projects yet</h2>
          <p className="text-[#141414b2] mb-6">Create your first project to start the pipeline</p>
          <Link to="/agency/projects/new" className="btn-primary px-8 py-3" data-testid="create-first-project-btn">
            <Plus className="w-5 h-5 inline mr-2" /> Create Project
          </Link>
        </div>
      ) : viewMode === "kanban" ? (
        <KanbanView projects={filtered} />
      ) : (
        <ListView projects={filtered} />
      )}
    </div>
  );
}

function KanbanView({ projects }) {
  return (
    <div className="grid grid-cols-6 gap-3 min-h-[60vh]" data-testid="kanban-view">
      {STAGES.map(stage => {
        const stageProjects = projects.filter(p => p.current_stage === stage);
        return (
          <div key={stage} className="flex flex-col">
            <div className="flex items-center gap-2 mb-3 px-2">
              <div className="w-2 h-2 rounded-full" style={{ background: STAGE_COLORS[stage] }} />
              <span className="text-xs font-medium text-[#141414b2] uppercase tracking-wider">
                {STAGE_LABELS[stage]}
              </span>
              <span className="text-xs text-[#141414b2] ml-auto">{stageProjects.length}</span>
            </div>
            <div className="flex-1 space-y-2">
              {stageProjects.map(project => (
                <Link
                  key={project.project_id}
                  to={`/agency/projects/${project.project_id}`}
                  className="block p-3 rounded-lg bg-[#f2f1ee] border border-black/[0.06] hover:border-black/[0.06] transition-all"
                  data-testid={`kanban-card-${project.project_id}`}
                >
                  <p className="text-sm font-medium mb-1 truncate">{project.name}</p>
                  {project.client_name && (
                    <p className="text-xs text-[#141414b2] truncate">{project.client_name}</p>
                  )}
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ListView({ projects }) {
  return (
    <div className="card overflow-hidden" data-testid="list-view">
      <table className="w-full">
        <thead>
          <tr className="border-b border-black/[0.06]">
            <th className="text-left text-xs text-[#141414b2] font-medium px-4 py-3">Project</th>
            <th className="text-left text-xs text-[#141414b2] font-medium px-4 py-3">Client</th>
            <th className="text-left text-xs text-[#141414b2] font-medium px-4 py-3">Stage</th>
            <th className="text-left text-xs text-[#141414b2] font-medium px-4 py-3">Progress</th>
            <th className="text-right text-xs text-[#141414b2] font-medium px-4 py-3"></th>
          </tr>
        </thead>
        <tbody>
          {projects.map(project => {
            const stageIdx = STAGES.indexOf(project.current_stage);
            const progress = Math.round(((stageIdx) / (STAGES.length - 1)) * 100);
            return (
              <tr key={project.project_id} className="border-b border-black/[0.06] hover:bg-black/[0.04] transition-colors">
                <td className="px-4 py-3">
                  <Link to={`/agency/projects/${project.project_id}`} className="font-medium hover:text-[#E63946]">
                    {project.name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-sm text-[#141414b2]">{project.client_name || "—"}</td>
                <td className="px-4 py-3">
                  <span className="text-xs px-2 py-1 rounded-full" style={{
                    background: `${STAGE_COLORS[project.current_stage]}20`,
                    color: STAGE_COLORS[project.current_stage]
                  }}>
                    {STAGE_LABELS[project.current_stage]}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 bg-black/[0.04] rounded-full overflow-hidden">
                      <div className="h-full bg-[#E63946] rounded-full transition-all" style={{ width: `${progress}%` }} />
                    </div>
                    <span className="text-xs text-[#141414b2]">{progress}%</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <Link to={`/agency/projects/${project.project_id}`}>
                    <ChevronRight className="w-4 h-4 text-[#141414b2]" />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
