import { useState, useEffect } from "react";
import { AlertCircle, Clock, CheckCircle2, Lock, Bell } from "lucide-react";

export default function ApprovalReminders({ projectId }) {
  const [reminders, setReminders] = useState([]);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchReminders(); }, [projectId]);

  const fetchReminders = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/reminders`, { credentials: "include" });
      const data = await res.json();
      setReminders(data.reminders || []);
    } catch (err) { console.error(err); }
  };

  if (reminders.length === 0) return null;

  const urgencyColors = {
    overdue: { bg: "bg-[#E63946]/10", border: "border-[#E63946]/20", text: "text-[#E63946]", icon: AlertCircle },
    attention: { bg: "bg-[#F59E0B]/10", border: "border-[#F59E0B]/20", text: "text-[#F59E0B]", icon: Clock },
    normal: { bg: "bg-[#3B82F6]/10", border: "border-[#3B82F6]/20", text: "text-[#3B82F6]", icon: Bell }
  };

  return (
    <div className="card p-4 space-y-2" data-testid="approval-reminders">
      <div className="flex items-center gap-2 mb-1">
        <Bell className="w-4 h-4 text-[#F59E0B]" />
        <h3 className="text-sm font-bold">Approval Reminders</h3>
      </div>
      {reminders.map(r => {
        const style = urgencyColors[r.urgency] || urgencyColors.normal;
        const Icon = style.icon;
        return (
          <div key={r.stage} className={`flex items-center gap-3 px-3 py-2 rounded-lg ${style.bg} border ${style.border}`} data-testid={`reminder-${r.stage}`}>
            <Icon className={`w-4 h-4 flex-shrink-0 ${style.text}`} />
            <div className="flex-1 min-w-0">
              <p className={`text-xs font-medium ${style.text}`}>{r.message}</p>
              <div className="flex items-center gap-2 mt-0.5">
                {r.has_locked ? (
                  <span className="text-[10px] text-[#10B981] flex items-center gap-0.5"><Lock className="w-2.5 h-2.5" /> Ready for approval</span>
                ) : (
                  <span className="text-[10px] text-[#141414b2]">Lock a final version to proceed</span>
                )}
                {r.hours_waiting > 0 && (
                  <span className="text-[10px] text-[#555]">{r.hours_waiting < 1 ? "<1h" : `${Math.round(r.hours_waiting)}h`} waiting</span>
                )}
              </div>
            </div>
            {r.urgency === "overdue" && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E63946] text-white font-bold animate-pulse">OVERDUE</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
