import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Plus, FolderKanban, ChevronRight, Search, Trash2, MoreHorizontal } from "lucide-react";
import { api } from "../../App";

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
  // null = no modal; otherwise the project being confirmed for deletion
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { fetchProjects(); }, []);

  const fetchProjects = async () => {
    try {
      const res = await api.get("/agency/projects");
      setProjects(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/agency/projects/${confirmDelete.project_id}`);
      setProjects(ps => ps.filter(p => p.project_id !== confirmDelete.project_id));
      setConfirmDelete(null);
    } catch (err) {
      console.error(err);
      if (err?.response?.status === 403) {
        alert("Only the project owner or an agency admin can delete this project.");
      } else if (err?.response?.status === 402) {
        // global CreditPaywall will have popped; no-op
      } else {
        alert("Failed to delete project. Please try again.");
      }
    } finally {
      setDeleting(false);
    }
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
        <KanbanView projects={filtered} onAskDelete={setConfirmDelete} />
      ) : (
        <ListView projects={filtered} onAskDelete={setConfirmDelete} />
      )}

      {confirmDelete && (
        <DeleteProjectModal
          project={confirmDelete}
          deleting={deleting}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={doDelete}
        />
      )}
    </div>
  );
}

function ProjectMenu({ project, onAskDelete }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onClick={e => e.stopPropagation()}>
      <button
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(o => !o); }}
        className="p-1.5 rounded-md hover:bg-black/[0.06] text-[#141414b2] hover:text-[#141414]"
        data-testid={`project-menu-${project.project_id}`}
        aria-label="Project actions"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-20 min-w-[160px] bg-white rounded-lg shadow-lg border border-black/[0.06] py-1">
            <button
              onClick={e => { e.preventDefault(); setOpen(false); onAskDelete(project); }}
              className="w-full text-left px-3 py-2 text-sm text-[#E63946] hover:bg-[#E63946]/10 flex items-center gap-2"
              data-testid={`delete-project-btn-${project.project_id}`}
            >
              <Trash2 className="w-4 h-4" /> Delete project
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function DeleteProjectModal({ project, deleting, onCancel, onConfirm }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" data-testid="delete-project-modal">
      <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
        <div className="w-10 h-10 bg-[#E63946]/10 rounded-lg flex items-center justify-center mb-4">
          <Trash2 className="w-5 h-5 text-[#E63946]" />
        </div>
        <h2 className="text-xl font-bold mb-2">Delete "{project.name}"?</h2>
        <p className="text-sm text-[#141414b2] mb-6">
          This permanently deletes the project along with <strong>every brief, character, script, storyboard, production file, and delivery asset</strong> attached to it. This cannot be undone.
        </p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={onCancel}
            disabled={deleting}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[#141414b2] hover:text-[#141414] hover:bg-black/[0.04]"
            data-testid="delete-project-cancel-btn"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={deleting}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E63946] text-white hover:bg-[#d62b3a] disabled:opacity-60"
            data-testid="delete-project-confirm-btn"
          >
            {deleting ? "Deleting…" : "Delete forever"}
          </button>
        </div>
      </div>
    </div>
  );
}

function KanbanView({ projects, onAskDelete }) {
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
                <div key={project.project_id} className="relative group">
                  <Link
                    to={`/agency/projects/${project.project_id}`}
                    className="block p-3 rounded-lg bg-[#f2f1ee] border border-black/[0.06] hover:border-black/[0.06] transition-all pr-9"
                    data-testid={`kanban-card-${project.project_id}`}
                  >
                    <p className="text-sm font-medium mb-1 truncate">{project.name}</p>
                    {project.client_name && (
                      <p className="text-xs text-[#141414b2] truncate">{project.client_name}</p>
                    )}
                  </Link>
                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <ProjectMenu project={project} onAskDelete={onAskDelete} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ListView({ projects, onAskDelete }) {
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
                  <div className="flex items-center justify-end gap-1">
                    <ProjectMenu project={project} onAskDelete={onAskDelete} />
                    <Link to={`/agency/projects/${project.project_id}`}>
                      <ChevronRight className="w-4 h-4 text-[#141414b2]" />
                    </Link>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
