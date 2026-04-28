import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAgency } from "./AgencyLayout";
import { Search, Tag, ShoppingBag, Star, Users, Plus, X, Trash2 } from "lucide-react";

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "ugc", label: "UGC" },
  { id: "product", label: "Product" },
  { id: "brand", label: "Brand" },
  { id: "explainer", label: "Explainer" },
  { id: "social", label: "Social Media" },
  { id: "general", label: "General" },
];

export default function TemplateMarketplace() {
  const navigate = useNavigate();
  const { agency } = useAgency();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchTemplates(); }, [category]);

  const fetchTemplates = async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (category !== "all") params.set("category", category);
    const res = await fetch(`${API}/api/agency/templates?${params}`, { credentials: "include" });
    setTemplates(await res.json());
    setLoading(false);
  };

  const filtered = templates.filter(t =>
    t.name.toLowerCase().includes(search.toLowerCase()) ||
    t.description.toLowerCase().includes(search.toLowerCase())
  );

  const deleteTemplate = async (templateId) => {
    try {
      await fetch(`${API}/api/agency/templates/${templateId}`, { method: "DELETE", credentials: "include" });
      setTemplates(ts => ts.filter(t => t.template_id !== templateId));
    } catch (e) { console.error(e); }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6" data-testid="template-marketplace">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Template Marketplace</h1>
          <p className="text-sm text-[#141414b2] mt-1">Reusable project templates — use, sell, or create your own</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary text-sm px-4 py-2 flex items-center gap-2" data-testid="create-template-btn">
          <Plus className="w-4 h-4" /> Create Template
        </button>
      </div>

      {/* Search + Filters */}
      <div className="flex items-center gap-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#141414]/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            className="input-field w-full py-2 text-sm"
            style={{ paddingLeft: "2.5rem" }}
            placeholder="Search templates..."
            data-testid="search-templates"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {CATEGORIES.map(c => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`text-xs px-3 py-1.5 rounded-full whitespace-nowrap transition-colors ${
                category === c.id ? "bg-[#E63946] text-white" : "bg-black/[0.04] text-[#141414b2] hover:bg-black/[0.06]"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>
      ) : filtered.length === 0 ? (
        <div className="card p-16 text-center">
          <ShoppingBag className="w-16 h-16 text-[#141414b2] mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">No templates yet</h2>
          <p className="text-sm text-[#141414b2] mb-6">Be the first to create a reusable template from a project</p>
          <button onClick={() => setShowCreate(true)} className="btn-primary px-6 py-2">Create Template</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(tmpl => (
            <TemplateCard key={tmpl.template_id} template={tmpl} onUse={() => navigate(`/agency/templates/${tmpl.template_id}`)} onDelete={deleteTemplate} />
          ))}
        </div>
      )}

      {/* Create Template Modal */}
      {showCreate && <CreateTemplateModal onClose={() => { setShowCreate(false); fetchTemplates(); }} />}
    </div>
  );
}

function TemplateCard({ template, onUse, onDelete }) {
  const handleDelete = (e) => {
    e.stopPropagation();
    if (onDelete) onDelete(template.template_id);
  };

  return (
    <div className="card overflow-hidden hover:border-black/[0.12] transition-all cursor-pointer group relative" onClick={onUse} data-testid={`template-${template.template_id}`}>
      <div className="p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs px-2 py-0.5 rounded-full bg-[#E63946]/10 text-[#E63946] font-medium">{template.category}</span>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold">{template.price > 0 ? `₹${template.price}` : "Credits"}</span>
            <button
              onClick={handleDelete}
              className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-[#E63946]/10 text-[#141414]/30 hover:text-[#E63946] transition-all"
              data-testid={`delete-template-${template.template_id}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <h3 className="font-bold mb-1 group-hover:text-[#E63946] transition-colors">{template.name}</h3>
        <p className="text-xs text-[#141414b2] line-clamp-2 mb-3">{template.description}</p>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 text-xs text-[#141414b2]">
            <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {template.uses_count} uses</span>
          </div>
          <p className="text-xs text-[#555]">by {template.creator_name || template.agency_name}</p>
        </div>
        {template.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-3">
            {template.tags.map(tag => (
              <span key={tag} className="text-xs bg-black/[0.04] text-[#141414b2] px-2 py-0.5 rounded">{tag}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CreateTemplateModal({ onClose }) {
  const [projects, setProjects] = useState([]);
  const [form, setForm] = useState({ name: "", description: "", category: "general", tags: "", price: 0, project_id: "" });
  const [submitting, setSubmitting] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => {
    fetch(`${API}/api/agency/projects`, { credentials: "include" })
      .then(r => r.json()).then(setProjects);
  }, []);

  const submit = async () => {
    if (!form.name.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`${API}/api/agency/templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...form,
          tags: form.tags.split(",").map(t => t.trim()).filter(Boolean),
          price: Number(form.price) || 0
        })
      });
      onClose();
    } catch (err) { console.error(err); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="card p-6 w-full max-w-lg" onClick={e => e.stopPropagation()} data-testid="create-template-modal">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-lg">Create Template</h2>
          <button onClick={onClose} className="text-[#141414b2] hover:text-[#141414]"><X className="w-5 h-5" /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1 block">Source Project (optional)</label>
            <select value={form.project_id} onChange={e => setForm({ ...form, project_id: e.target.value })} className="input-field w-full text-sm">
              <option value="">Start from scratch</option>
              {projects.map(p => <option key={p.project_id} value={p.project_id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Template Name *</label>
            <input className="input-field w-full" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g., Jeevansathi-style UGC Ad" data-testid="template-name-input" />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Description</label>
            <textarea className="input-field w-full h-20 resize-none" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="What makes this template useful?" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium mb-1 block">Category</label>
              <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className="input-field w-full text-sm">
                {CATEGORIES.filter(c => c.id !== "all").map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Price (₹)</label>
              <input type="number" className="input-field w-full" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder="Credits required" />
            </div>
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Tags (comma separated)</label>
            <input className="input-field w-full" value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} placeholder="ugc, wedding, fomo" />
          </div>
          <button onClick={submit} disabled={submitting} className="btn-primary w-full py-3" data-testid="submit-template-btn">
            {submitting ? "Creating..." : "Publish Template"}
          </button>
        </div>
      </div>
    </div>
  );
}
