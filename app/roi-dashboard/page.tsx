"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { calculateMetrics, calculateFunnel, calculateEV, getMonthRange, type Account, type Reset, type Payout } from "@/lib/roi-calculations";

type AccountRow = Account & {
  id: string;
  name?: string;
  account_name?: string;
  firm?: string | null;
  firm_id?: string;
  firm_name: string;
  total_cost: number;
  total_payouts: number;
  reset_total: number;
  net: number;
};

const moneyFmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (v: number) => moneyFmt.format(v || 0);

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  return dateStr.split('T')[0];
}

const STATUS_COLORS: Record<string, { bg: string; text: string; badge: string }> = {
  eval_active: { bg: "rgba(59, 130, 246, 0.1)", text: "#93c5fd", badge: "🟡" },
  eval_failed: { bg: "rgba(239, 68, 68, 0.1)", text: "#fca5a5", badge: "🔴" },
  passed: { bg: "rgba(34, 197, 94, 0.1)", text: "#86efac", badge: "🟢" },
  funded: { bg: "rgba(168, 85, 247, 0.1)", text: "#c4b5fd", badge: "💰" },
  closed: { bg: "rgba(107, 114, 128, 0.1)", text: "#d1d5db", badge: "⚫" }
};

export default function RoiDashboardPageV2() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [resets, setResets] = useState<Reset[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [firms, setFirms] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [firm, setFirm] = useState<string>("all");
  const [status, setStatus] = useState<string>("all");
  const [kpiMode, setKpiMode] = useState<"month" | "lifetime">("month");

  // Modals
  const [addEvalModal, setAddEvalModal] = useState(false);
  const [evalForm, setEvalForm] = useState({ firm: "", account_name: "", purchase_date: "", purchase_price: "", quantity: "1", notes: "" });
  const [selectedAccount, setSelectedAccount] = useState<AccountRow | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (kpiMode === "month" && month) query.set("month", month);
      if (firm && firm !== "all") query.set("firm_id", firm);
      if (status && status !== "all") query.set("status", status);

      const [accountsRes, resets_Res, payoutsRes, firmsRes] = await Promise.all([
        fetch(`/api/roi/accounts?${query}`),
        fetch("/api/roi/account-resets"),
        fetch("/api/roi/account-payouts?status=paid"),
        fetch("/api/roi/firms")
      ]);

      const accountsData = await accountsRes.json();
      const resetsData = await resets_Res.json();
      const payoutsData = await payoutsRes.json();
      const firmsData = await firmsRes.json();

      setAccounts(accountsData.accounts ?? []);
      setResets(resetsData.resets ?? []);
      setPayouts(payoutsData.payouts ?? []);
      setFirms(firmsData.firms ?? []);
    } catch (err) {
      console.error("Failed to load data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [month, firm, status, kpiMode]);

  // Calculations
  const dateRange = kpiMode === "month" && month ? getMonthRange(Number(month.split("-")[0]), Number(month.split("-")[1])) : null;
  const firmFilter = firm !== "all" ? firm : null;

  const metrics = useMemo(() => {
    console.log("calculateMetrics input:", { accountsCount: accounts.length, resetsCount: resets.length, payoutsCount: payouts.length, dateRange, firmFilter });
    console.log("Sample account:", accounts[0]);
    return calculateMetrics(accounts, resets, payouts, dateRange, firmFilter);
  }, [accounts, resets, payouts, dateRange, firmFilter]);

  // For funnel/EV: use full date range if in lifetime mode (null dateRange)
  const funnelDateRange = dateRange || { startDate: "2000-01-01", endDate: "2099-12-31" };
  const funnel = useMemo(() => calculateFunnel(accounts, resets, payouts, funnelDateRange, firmFilter), [accounts, resets, payouts, funnelDateRange, firmFilter]);
  const ev = useMemo(() => calculateEV(accounts, resets, payouts, funnelDateRange, firmFilter), [accounts, resets, payouts, funnelDateRange, firmFilter]);

  const handleAddEval = async () => {
    if (!evalForm.firm || !evalForm.purchase_date || !evalForm.purchase_price) {
      alert("Fill all required fields: Firm, Purchase Date, Purchase Price");
      return;
    }

    try {
      const payload = {
        firm_id: evalForm.firm,
        account_name: evalForm.account_name || `Eval`,
        purchase_date: evalForm.purchase_date,
        purchase_price: Number(evalForm.purchase_price),
        quantity: Number(evalForm.quantity),
        notes: evalForm.notes
      };
      console.log("Sending payload:", payload);

      const res = await fetch("/api/roi/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const json = await res.json();

      if (res.ok) {
        setAddEvalModal(false);
        setEvalForm({ firm: "", account_name: "", purchase_date: "", purchase_price: "", quantity: "1", notes: "" });
        loadAll();
      } else {
        alert(`Failed to add evaluation: ${json.error || "Unknown error"}`);
        console.error("API Error:", json);
      }
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : "Failed to add evaluation"}`);
      console.error("Fetch Error:", err);
    }
  };

  const handleUpdateStatus = async (accountId: string, newStatus: string) => {
    const res = await fetch("/api/roi/accounts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: accountId, status: newStatus })
    });

    if (res.ok) {
      loadAll();
    } else {
      alert("Failed to update status");
    }
  };

  return (
    <div className="container" style={{ paddingBottom: 30 }}>
      <div style={{ marginBottom: 12, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <h1>Prop Firm ROI</h1>
          <div className="sub">Track evaluation lifecycle and performance.</div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginLeft: "auto" }}>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="input" />
          <select value={firm} onChange={(e) => setFirm(e.target.value)} className="input">
            <option value="all">All firms</option>
            {firms.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="input">
            <option value="all">All statuses</option>
            <option value="eval_active">Active</option>
            <option value="eval_failed">Failed</option>
            <option value="passed">Passed</option>
            <option value="funded">Funded</option>
            <option value="closed">Closed</option>
          </select>
          <button className="btn" onClick={() => setAddEvalModal(true)} style={{ height: 40, padding: "0 16px" }}>+ Add Evaluation</button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <button className="btn" style={{ height: 32, padding: "0 12px", opacity: kpiMode === "month" ? 1 : 0.7 }} onClick={() => setKpiMode("month")}>
          This Month
        </button>
        <button className="btn" style={{ height: 32, padding: "0 12px", opacity: kpiMode === "lifetime" ? 1 : 0.7 }} onClick={() => setKpiMode("lifetime")}>
          Lifetime
        </button>
      </div>

      {/* Metrics Cards */}
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Spend</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: "#fca5a5" }}>{loading ? "—" : money(metrics.totalSpend)}</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Payouts</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: "#6ee7b7" }}>{loading ? "—" : money(metrics.totalPayouts)}</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Net</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: metrics.net >= 0 ? "#6ee7b7" : "#fca5a5" }}>{loading ? "—" : money(metrics.net)}</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>ROI %</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: metrics.roiPct === null ? "var(--muted)" : metrics.roiPct >= 0 ? "#6ee7b7" : "#fca5a5" }}>
            {loading ? "—" : metrics.roiPct === null ? "—" : `${metrics.roiPct.toFixed(1)}%`}
          </div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Evals</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: "white" }}>{loading ? "—" : metrics.evalsPurchased}</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Passed</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: "white" }}>{loading ? "—" : `${metrics.passed} (${metrics.evalPassRate === null ? "—" : metrics.evalPassRate.toFixed(1)}%)`}</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Funded</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: "white" }}>{loading ? "—" : `${metrics.funded}`}</div>
        </div>
        <div className="card" style={{ padding: 16, background: ev.evPerEval >= 0 ? "rgba(34, 197, 94, 0.1)" : "rgba(239, 68, 68, 0.1)" }}>
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>EV per Eval</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8, color: ev.evPerEval >= 0 ? "#6ee7b7" : "#fca5a5" }}>
            {loading ? "—" : money(ev.evPerEval)}
          </div>
          <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 4 }}>Payout {ev.payoutChance.toFixed(0)}% | Break-even {ev.breakEvenPayoutChance.toFixed(0)}%</div>
        </div>
      </div>

      {/* Funnel */}
      <div className="card" style={{ marginBottom: 16, padding: 16 }}>
        <div style={{ fontWeight: 700, marginBottom: 12 }}>Funnel (Purchased in Period)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12 }}>
          {funnel.map((step) => (
            <div key={step.label} style={{ padding: 12, background: "rgba(59, 130, 246, 0.1)", borderRadius: 8, textAlign: "center" }}>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{step.label}</div>
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: "#93c5fd" }}>{step.count}</div>
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{step.percentage}%</div>
            </div>
          ))}
        </div>
      </div>

      {/* Accounts Table */}
      <div className="card" style={{ padding: 16 }}>
        <div style={{ fontWeight: 700, marginBottom: 12 }}>Accounts</div>
        {loading ? (
          <div style={{ color: "var(--muted)" }}>Loading...</div>
        ) : accounts.length === 0 ? (
          <div style={{ color: "var(--muted)" }}>No accounts yet.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "rgba(26, 47, 71, 0.5)", borderBottom: "2px solid var(--border)" }}>
                  <th style={{ padding: "12px", textAlign: "left", fontWeight: 600 }}>Firm</th>
                  <th style={{ padding: "12px", textAlign: "left", fontWeight: 600 }}>Account</th>
                  <th style={{ padding: "12px", textAlign: "left", fontWeight: 600 }}>Status</th>
                  <th style={{ padding: "12px", textAlign: "right", fontWeight: 600 }}>Resets</th>
                  <th style={{ padding: "12px", textAlign: "right", fontWeight: 600 }}>Cost</th>
                  <th style={{ padding: "12px", textAlign: "right", fontWeight: 600 }}>Payouts</th>
                  <th style={{ padding: "12px", textAlign: "right", fontWeight: 600 }}>Net</th>
                  <th style={{ padding: "12px", textAlign: "left", fontWeight: 600 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "12px" }}>{acc.firm_name}</td>
                    <td style={{ padding: "12px", fontSize: 12, color: "var(--muted)" }}>{acc.name}</td>
                    <td style={{ padding: "12px" }}>
                      <span style={{ padding: "4px 8px", borderRadius: 4, background: STATUS_COLORS[acc.status].bg, color: STATUS_COLORS[acc.status].text, fontSize: 11, fontWeight: 500 }}>
                        {STATUS_COLORS[acc.status].badge} {acc.status.replace("_", " ")}
                      </span>
                    </td>
                    <td style={{ padding: "12px", textAlign: "right", color: "var(--muted)" }}>{acc.reset_total > 0 ? `${resets.filter(r => r.account_id === acc.id).length}x ${money(acc.reset_total)}` : "—"}</td>
                    <td style={{ padding: "12px", textAlign: "right", color: "#fca5a5" }}>{money(acc.total_cost)}</td>
                    <td style={{ padding: "12px", textAlign: "right", color: "#6ee7b7" }}>{money(acc.total_payouts)}</td>
                    <td style={{ padding: "12px", textAlign: "right", fontWeight: 600, color: acc.net >= 0 ? "#6ee7b7" : "#fca5a5" }}>{money(acc.net)}</td>
                    <td style={{ padding: "12px" }}>
                      <div style={{ display: "flex", gap: 4, fontSize: 11 }}>
                        {acc.status === "eval_active" && (
                          <>
                            <button onClick={() => handleUpdateStatus(acc.id, "eval_failed")} style={{ padding: "4px 8px", cursor: "pointer", background: "rgba(239, 68, 68, 0.2)", border: "1px solid #f87171", color: "#fca5a5", borderRadius: 4, fontWeight: 500 }}>Fail</button>
                            <button onClick={() => handleUpdateStatus(acc.id, "passed")} style={{ padding: "4px 8px", cursor: "pointer", background: "rgba(34, 197, 94, 0.2)", border: "1px solid #4ade80", color: "#86efac", borderRadius: 4, fontWeight: 500 }}>Pass</button>
                          </>
                        )}
                        {acc.status === "passed" && (
                          <button onClick={() => handleUpdateStatus(acc.id, "funded")} style={{ padding: "4px 8px", cursor: "pointer", background: "rgba(168, 85, 247, 0.2)", border: "1px solid #c084fc", color: "#c4b5fd", borderRadius: 4, fontWeight: 500 }}>Fund</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Evaluation Modal */}
      {addEvalModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, backdropFilter: "blur(4px)" }}>
          <div style={{ width: 420, maxWidth: "90vw", borderRadius: 12, padding: 24, border: "1px solid var(--border)", background: "linear-gradient(135deg, var(--card) 0%, var(--cardSoft) 100%)", boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5)" }}>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 12 }}>Add Evaluation</div>
            <div style={{ display: "grid", gap: 10 }}>
              <select className="input" value={evalForm.firm} onChange={(e) => setEvalForm({ ...evalForm, firm: e.target.value })}>
                <option value="">Select firm</option>
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
              <input className="input" placeholder="Account name (optional)" value={evalForm.account_name} onChange={(e) => setEvalForm({ ...evalForm, account_name: e.target.value })} />
              <input className="input" type="date" value={evalForm.purchase_date} onChange={(e) => setEvalForm({ ...evalForm, purchase_date: e.target.value })} />
              <input className="input" type="number" placeholder="Purchase price" value={evalForm.purchase_price} onChange={(e) => setEvalForm({ ...evalForm, purchase_price: e.target.value })} />
              <input className="input" type="number" placeholder="Quantity" min="1" value={evalForm.quantity} onChange={(e) => setEvalForm({ ...evalForm, quantity: e.target.value })} />
              <input className="input" placeholder="Notes" value={evalForm.notes} onChange={(e) => setEvalForm({ ...evalForm, notes: e.target.value })} />
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 12, justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setAddEvalModal(false)}>Cancel</button>
              <button className="btn" onClick={handleAddEval}>Add</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
