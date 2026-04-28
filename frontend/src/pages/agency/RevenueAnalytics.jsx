import { useState, useEffect } from "react";
import { BarChart3, TrendingUp, DollarSign, Package, Layers, ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";

const STAGE_COLORS = {
  brief: "#3B82F6", character: "#8B5CF6", storyboard: "#F59E0B",
  script: "#10B981", production: "#E63946", delivery: "#06B6D4"
};

export default function RevenueAnalytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await fetch(`${API}/api/agency/analytics/revenue`, { credentials: "include" });
        setData(await res.json());
      } catch (err) { console.error(err); }
      finally { setLoading(false); }
    };
    fetchData();
  }, [API]);

  if (loading) return <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>;
  if (!data) return null;

  const { total_revenue, templates, projects_count, stage_distribution, monthly_projects, commission_rate } = data;
  const netRevenue = total_revenue * (1 - commission_rate);
  const platformFee = total_revenue * commission_rate;

  // Sorted months
  const months = Object.keys(monthly_projects).sort();
  const maxMonthly = Math.max(...Object.values(monthly_projects), 1);

  return (
    <div className="max-w-6xl mx-auto space-y-6" data-testid="revenue-analytics">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate("/agency")} className="text-[#141414b2] hover:text-[#141414]">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold">Revenue & Analytics</h1>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="card p-5" data-testid="total-revenue-card">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-[#10B981]/15 flex items-center justify-center">
              <DollarSign className="w-4 h-4 text-[#10B981]" />
            </div>
            <span className="text-xs text-[#141414b2]">Total Revenue</span>
          </div>
          <p className="text-2xl font-bold text-[#10B981]">${total_revenue.toFixed(2)}</p>
        </div>
        <div className="card p-5" data-testid="net-revenue-card">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-[#3B82F6]/15 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-[#3B82F6]" />
            </div>
            <span className="text-xs text-[#141414b2]">Net Revenue</span>
          </div>
          <p className="text-2xl font-bold text-[#3B82F6]">${netRevenue.toFixed(2)}</p>
          <p className="text-[10px] text-[#555] mt-1">{(commission_rate * 100)}% platform fee: ${platformFee.toFixed(2)}</p>
        </div>
        <div className="card p-5" data-testid="templates-card">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-[#8B5CF6]/15 flex items-center justify-center">
              <Package className="w-4 h-4 text-[#8B5CF6]" />
            </div>
            <span className="text-xs text-[#141414b2]">Templates</span>
          </div>
          <p className="text-2xl font-bold">{templates.length}</p>
          <p className="text-[10px] text-[#555] mt-1">{templates.reduce((s, t) => s + t.uses, 0)} total uses</p>
        </div>
        <div className="card p-5" data-testid="projects-card">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-[#F59E0B]/15 flex items-center justify-center">
              <Layers className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <span className="text-xs text-[#141414b2]">Active Projects</span>
          </div>
          <p className="text-2xl font-bold">{projects_count}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Pipeline Distribution */}
        <div className="card p-5" data-testid="stage-distribution">
          <h3 className="text-sm font-bold mb-4 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#141414b2]" /> Pipeline Distribution
          </h3>
          <div className="space-y-3">
            {Object.entries(stage_distribution).length === 0 ? (
              <p className="text-xs text-[#555] text-center py-4">No project data yet</p>
            ) : (
              Object.entries(stage_distribution).map(([stage, count]) => {
                const maxCount = Math.max(...Object.values(stage_distribution), 1);
                return (
                  <div key={stage} className="flex items-center gap-3">
                    <span className="text-xs text-[#141414b2] w-20 capitalize">{stage}</span>
                    <div className="flex-1 h-5 bg-white rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${(count / maxCount) * 100}%`,
                          background: STAGE_COLORS[stage] || "#555"
                        }}
                      />
                    </div>
                    <span className="text-xs font-bold w-6 text-right">{count}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Monthly Projects Chart */}
        <div className="card p-5" data-testid="monthly-projects">
          <h3 className="text-sm font-bold mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#141414b2]" /> Monthly Projects
          </h3>
          {months.length === 0 ? (
            <p className="text-xs text-[#555] text-center py-4">No data yet</p>
          ) : (
            <div className="flex items-end gap-2 h-32">
              {months.map(m => {
                const val = monthly_projects[m];
                const height = (val / maxMonthly) * 100;
                return (
                  <div key={m} className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-[10px] font-bold text-white">{val}</span>
                    <div className="w-full rounded-t-md bg-[#8B5CF6]" style={{ height: `${Math.max(height, 8)}%` }} />
                    <span className="text-[9px] text-[#555] whitespace-nowrap">{m.split("-")[1]}/{m.split("-")[0].slice(2)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Template Performance */}
        <div className="card p-5" data-testid="template-performance">
          <h3 className="text-sm font-bold mb-4 flex items-center gap-2">
            <Package className="w-4 h-4 text-[#141414b2]" /> Template Performance
          </h3>
          {templates.length === 0 ? (
            <p className="text-xs text-[#555] text-center py-4">No templates published yet</p>
          ) : (
            <div className="space-y-3">
              {templates.slice(0, 5).map(t => (
                <div key={t.template_id} className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{t.name}</p>
                    <p className="text-[10px] text-[#555]">{t.uses} uses · ${t.price}/use</p>
                  </div>
                  <span className="text-xs font-bold text-[#10B981]">${t.revenue.toFixed(2)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
