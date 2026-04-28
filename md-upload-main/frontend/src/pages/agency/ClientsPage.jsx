import { useState, useEffect } from "react";
import { useAgency } from "./AgencyLayout";
import { Users, Plus, Mail, X } from "lucide-react";

export default function ClientsPage() {
  const [clients, setClients] = useState([]);
  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchClients(); }, []);

  const fetchClients = async () => {
    try {
      const res = await fetch(`${API}/api/agency/clients`, { credentials: "include" });
      setClients(await res.json());
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const invite = async () => {
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`${API}/api/agency/members/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, name, role: "client" })
      });
      setEmail(""); setName(""); setShowInvite(false);
      fetchClients();
    } catch (err) { console.error(err); }
    finally { setSubmitting(false); }
  };

  if (loading) return <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6" data-testid="clients-page">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Clients</h1>
        <button onClick={() => setShowInvite(true)} className="btn-primary text-sm px-4 py-2 flex items-center gap-2" data-testid="invite-client-btn">
          <Plus className="w-4 h-4" /> Invite Client
        </button>
      </div>

      {showInvite && (
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-sm">Invite Client</h3>
            <button onClick={() => setShowInvite(false)} className="text-[#141414b2] hover:text-[#141414]"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex gap-3">
            <input type="text" value={name} onChange={e => setName(e.target.value)} className="input-field flex-1 text-sm" placeholder="Name" data-testid="client-name-input" />
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="input-field flex-1 text-sm" placeholder="Email" data-testid="client-email-input" />
            <button onClick={invite} disabled={submitting} className="btn-primary text-sm px-6" data-testid="send-invite-btn">
              {submitting ? "..." : "Invite"}
            </button>
          </div>
        </div>
      )}

      {clients.length === 0 ? (
        <div className="card p-16 text-center">
          <Users className="w-12 h-12 text-[#141414b2] mx-auto mb-3" />
          <h2 className="text-lg font-bold mb-2">No clients yet</h2>
          <p className="text-sm text-[#141414b2]">Invite clients to collaborate on projects</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          {clients.map((client, idx) => (
            <div key={idx} className={`flex items-center justify-between p-4 ${idx > 0 ? "border-t border-black/[0.06]" : ""}`} data-testid={`client-${client.email}`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#3B82F6]/15 rounded-full flex items-center justify-center">
                  <span className="text-[#3B82F6] font-bold text-sm">{(client.name || client.email)?.[0]?.toUpperCase()}</span>
                </div>
                <div>
                  <p className="font-medium text-sm">{client.name || "Unnamed"}</p>
                  <p className="text-xs text-[#141414b2]">{client.email}</p>
                </div>
              </div>
              <span className={`text-xs px-2 py-1 rounded-full ${client.status === "invited" ? "bg-[#F59E0B]/15 text-[#F59E0B]" : "bg-[#10B981]/15 text-[#10B981]"}`}>
                {client.status || "invited"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
