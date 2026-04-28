import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function NewProject() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", description: "", client_name: "" });
  const [submitting, setSubmitting] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/agency/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form)
      });
      const project = await res.json();
      navigate(`/agency/projects/${project.project_id}`);
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto" data-testid="new-project-page">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-[#141414b2] hover:text-[#141414] text-sm mb-6">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>

      <div className="card p-8">
        <h1 className="text-2xl font-bold mb-1">New Project</h1>
        <p className="text-[#141414b2] text-sm mb-6">Set up a new project to begin the production pipeline.</p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-medium mb-1.5">Project Name *</label>
            <input
              type="text" required value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              className="input-field w-full"
              placeholder="e.g., Jeevansathi UGC Campaign"
              data-testid="project-name-input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Client Name</label>
            <input
              type="text" value={form.client_name}
              onChange={e => setForm({ ...form, client_name: e.target.value })}
              className="input-field w-full"
              placeholder="e.g., Jeevansathi"
              data-testid="client-name-input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Description</label>
            <textarea
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
              className="input-field w-full h-24 resize-none"
              placeholder="Brief overview of the project..."
              data-testid="project-desc-input"
            />
          </div>
          <button type="submit" disabled={submitting} className="btn-primary w-full py-3" data-testid="submit-project-btn">
            {submitting ? "Creating..." : "Create Project"}
          </button>
        </form>
      </div>
    </div>
  );
}
