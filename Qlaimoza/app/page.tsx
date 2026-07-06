"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  type Edge,
  type Node,
  BackgroundVariant,
} from "reactflow";
import "reactflow/dist/style.css";
import {
  Shield, Upload, FileText, CheckCircle, Play, Sparkles,
  Loader2, Database, AlertCircle, Edit, ArrowRight,
  AlertTriangle, Scale, BookOpen, ChevronDown, ChevronUp,
  Download, Copy, Check, RefreshCw, BarChart2, Mic,
  Phone, Lock, Zap, Brain, Activity, Star, Award,
  Globe, Mail, HardDrive, FileSearch,
  // logic code4 additions
  Users, DollarSign, Volume2, Swords,
  // logic code4 upgrade additions
  ShieldCheck, Cpu, CreditCard, ExternalLink,
  // logic code4 upgrade — panel navigation
  ChevronRight, ChevronLeft,
  // Streamlit/MotherDuck BI integration
  BarChart4,
  // logic code5: P2P Co-Pilot
  PhoneCall, VolumeX,
  // logic code6: Mission Control Dispatch + Underpayment Hunter
  Send, Smartphone, Printer,
  // enterprise v5
  TrendingUp,
} from "lucide-react";

// logic code4 — financial + threat feed imports
import {
  calculateClaimArbitrage,
  evaluateFactoringOffer,
  activeNetworkThreats,
  generateSettlementReceipt,
  compiledLocalRules,
  type ClaimAudit,
  type FactoringOffer,
  type CrowdThreat,
  type PreSubmissionRule,
  type SettlementReceipt,
} from "@/lib/tools";

// Enterprise v5 imports
import {
  enterpriseGraph,
  generateFHIRBundle,
  evaluationLabMetrics,
  activeIntegrations,
  ACTIVE_GOVERNANCE,
  ENTERPRISE_CLAIMS,
  type EnterpriseClaim,
  type FHIRClaimBundle,
  type GovernanceMetadata,
} from "@/lib/enterprise";

// ─────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────
type PipelineTab = "intake" | "verification" | "generation";

interface AgentStep {
  agent: string;
  status: "running" | "success" | "error";
  message: string;
  data?: Record<string, unknown>;
}

interface ParsedWinner {
  patientName?: string;
  claimId?: string;
  insuranceProvider?: string;
  procedure: string; billingCode: string; denialReason: string;
  diagnosisCode?: string; insurer?: string; policyNumber?: string;
  denialDate?: string; isEmergency?: boolean;
}

interface DarkPattern {
  type: string; description: string;
  severity: "High" | "Medium" | "Low"; recommendation: string;
}
interface LegalFramework { name: string; citation: string; }
interface ClinicalPaper { title: string; journal: string; year: string; }
interface PIIMap { [token: string]: string; }

// ─────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────
const US_STATES = ["CA", "TX", "NY", "FL", "IL", "PA", "OH", "GA", "NC", "MI", "WA", "AZ", "MA", "TN", "IN"];
const PLAN_TYPES = ["Private/Commercial", "Employer Group Plan", "ACA Marketplace", "Medicare Advantage", "Medicaid", "Individual Plan", "Government/Public", "HMO/Managed Care"];

// logic code4 — top-level dashboard tabs
type DashboardTab = "pipeline" | "threats" | "factoring" | "p2p" | "underpayment" | "enterprise";

// ─────────────────────────────────────────────────────────────
// logic code6: SILENT UNDERPAYMENT LEDGER
// Cross-references 835 Remittance files vs. contracted rates
// ─────────────────────────────────────────────────────────────
interface UnderpaymentRow {
  claimId: string;
  payer: string;
  procedure: string;
  contractedRate: number;
  actualPaid: number;
  variance: number;
  reason: string;
}

const underpaymentLedger: UnderpaymentRow[] = [
  { claimId: "CLM-IN-7711", payer: "Star Health India", procedure: "Lumbar MRI (ROHINI-72148)", contractedRate: 18500, actualPaid: 14200, variance: -4300, reason: "TPA Modifier Reduction — Missing Motor Deficit Flag" },
  { claimId: "CLM-IN-7712", payer: "Niva Bupa", procedure: "Denosumab Injection", contractedRate: 32000, actualPaid: 19500, variance: -12500, reason: "Bundling Error — ROHINI Code Mismatch" },
  { claimId: "CLM-IN-7713", payer: "ICICI Lombard", procedure: "Knee Arthroplasty", contractedRate: 195000, actualPaid: 181000, variance: -14000, reason: "Fee Schedule Drift — Rate Revision Not Applied" },
  { claimId: "CLM-IN-7714", payer: "Care Health", procedure: "Physiotherapy Package (10 sessions)", contractedRate: 12000, actualPaid: 7200, variance: -4800, reason: "Session Cap Imposed Without Policy Basis" },
  { claimId: "CLM-US-7715", payer: "Anthem BCBS (US)", procedure: "PT Evaluation", contractedRate: 26560, actualPaid: 16185, variance: -10375, reason: "Timely Filing Flag — Not Substantiated" },
];

const totalUnderpaymentVariance = underpaymentLedger.reduce((sum, r) => sum + Math.abs(r.variance), 0);

// logic code4 — seed claims for arbitrage / factoring calculators (India-first, with US global comparisons)
const SAMPLE_DENIALS: Omit<ClaimAudit, "expectedROI" | "recommendation">[] = [
  { claimId: "CLM-IN-7721", payerName: "Star Health India", billingCode: "ROHINI-72148", claimValue: 185000, historicalOverturnRate: 0.83, estimatedLaborCost: 4500 },
  { claimId: "CLM-IN-3301", payerName: "Niva Bupa", billingCode: "ROHINI-J0897", claimValue: 320000, historicalOverturnRate: 0.92, estimatedLaborCost: 6000 },
  { claimId: "CLM-IN-5502", payerName: "ICICI Lombard", billingCode: "ROHINI-93000", claimValue: 42000, historicalOverturnRate: 0.55, estimatedLaborCost: 3500 },
  { claimId: "CLM-US-9011", payerName: "Aetna (US)", billingCode: "72148", claimValue: 99600, historicalOverturnRate: 0.85, estimatedLaborCost: 12450 },
];

// State/region selector — India-first, then US states, then global regions
const GAPS_STATES = [
  // India
  "Maharashtra", "Delhi NCR", "Karnataka", "Tamil Nadu", "Gujarat",
  "Rajasthan", "West Bengal", "Uttar Pradesh", "Telangana", "Kerala",
  // United States
  "California", "Texas", "New York", "Florida", "Illinois",
  "Pennsylvania", "Ohio", "Georgia", "North Carolina", "Michigan",
  // Global
  "United Kingdom", "UAE", "Singapore", "Australia",
];

// logic code4 upgrade — Banking / Wire transaction step labels (India-first + global context)
const BANKING_STEPS = [
  "AI Underwriting Risk & Recoverability Verification (CIBIL / Experian India)",
  "Cryptographic Ledger Trust Certification & NACH Mandate Signing",
  "Securing Institutional Liquidity Escrow via RBI-Licensed NBFC",
  "Dispatching IMPS / UPI Instant Settlement or FedNow Wire Protocol",
];

// Streamlit/MotherDuck BI Analytics URL
// Database: "Claim" — ATTACH 'md:_share/Claim/70750b10-f047-455c-a606-76a4ad9f92dc'
const STREAMLIT_BASE_URL = "https://analyzervisualizertool1-54ti2gegfrbe49o3upcyk3.streamlit.app";

// ─────────────────────────────────────────────────────────────
// logic code5: LIVE THREAT POOL (hyper-realistic real-world events)
// ─────────────────────────────────────────────────────────────
const realWorldThreatPool = [
  // ── India (IRDAI / TPA / ROHINI) ──────────────────────────────
  { payer: "Star Health India", code: "ROHINI-72148", state: "Maharashtra", level: "CRITICAL", desc: "Star Health TPA algorithm v3.1 auto-denying lumbar MRI claims without motor-deficit flag. Requires IRDAI Circular 14.2 exemption language in attending physician notes." },
  { payer: "Niva Bupa", code: "ROHINI-J0897", state: "Karnataka", level: "HIGH", desc: "Niva Bupa portal batch-rejecting osteoporosis injection claims citing 'insufficient BMD documentation' despite T-score ≤ -2.5 being submitted." },
  { payer: "ICICI Lombard", code: "ROHINI-93306", state: "Delhi NCR", level: "MODERATE", desc: "ICICI Lombard introducing 30-day cooling period for cardiac echo claims — overriding previously approved pre-auth for ICU patients." },
  { payer: "New India Assurance", code: "ROHINI-81408", state: "Tamil Nadu", level: "HIGH", desc: "Government insurer algorithmic gateway blocking genomic sequencing panels for hereditary cancer patients without oncologist secondary sign-off." },
  { payer: "Care Health", code: "ROHINI-97110", state: "Gujarat", level: "MODERATE", desc: "Care Health capping physiotherapy at 10 sessions per admission — overriding specialist-recommended rehab protocols for post-operative patients." },
  // ── United States (CMS / Commercial) ──────────────────────────
  { payer: "Optum / UHC", code: "99214", state: "National", level: "CRITICAL", desc: "Optum AI v4.2 rolled out overnight. 410% spike in Level 4 Office Visit downcoding. Requires immediate modifier 25 enforcement." },
  { payer: "Medicare Advantage", code: "Inpatient", state: "FL", level: "HIGH", desc: "New algorithmic threshold: Two-midnight rule aggressively audited for all cardiac admissions in Florida Medicare Advantage plans." },
  { payer: "Cigna", code: "81408", state: "TX", level: "CRITICAL", desc: "PxDx automated system batch-denying genomic sequencing panels without human medical director review — violating ACA parity rules." },
  { payer: "Anthem BCBS", code: "J9312", state: "CA", level: "MODERATE", desc: "Rituximab claims facing 45-day adjudication latency due to new prior-auth API gateway updates. Temporary workaround: paper appeal with Peer-to-Peer request." },
  { payer: "Humana", code: "97110", state: "NY", level: "HIGH", desc: "Systematic rejection of Physical Therapy claims exceeding 12 visits annually — overriding previous New York state mandate protections." },
  // ── Global / Multi-jurisdiction ───────────────────────────────
  { payer: "Bupa Global", code: "ICD-M54.16", state: "UAE", level: "HIGH", desc: "Bupa Global Middle East implementing new pre-auth AI tool causing 60% false-positive denials for spinal imaging in expat policies." },
  { payer: "AXA Health", code: "CPT-72148", state: "UK", level: "MODERATE", desc: "AXA Health UK introducing mandatory GP referral validation for specialist-ordered MRIs — adding 2-week administrative delay to acute cases." },
];

const generateRandomThreat = (): CrowdThreat & { isNew: boolean } => {
  const t = realWorldThreatPool[Math.floor(Math.random() * realWorldThreatPool.length)];
  return {
    timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    payer: t.payer,
    billingCode: t.code,
    state: t.state,
    threatLevel: t.level as CrowdThreat["threatLevel"],
    description: t.desc,
    isNew: true,
  };
};

/** Formats a number as ₹ INR with en-IN locale (Indian numbering system) */
const formatCurrency = (val: number) =>
  "₹" + new Intl.NumberFormat("en-IN").format(Math.round(val));

/** Formats as USD for global comparison */
const formatUSD = (val: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(val);

/**
 * Opens Streamlit BI dashboard with autonomous claim_id injection via URL params.
 * MotherDuck connection and query execution happens automatically on the Streamlit side.
 */
const openBIAnalytics = (claimId: string) => {
  if (!claimId.trim()) {
    alert("Please enter a Claim ID before opening analytics.");
    return;
  }
  const url = `${STREAMLIT_BASE_URL}/?claim_id=${encodeURIComponent(claimId)}`;
  window.open(url, "_blank", "noopener,noreferrer");
};

const COUNTRIES = [
  { value: "United States", label: "🇺🇸  United States (Federal & State Law)" },
  { value: "United Kingdom", label: "🇬🇧  United Kingdom (NHS / Private)" },
  { value: "India", label: "🇮🇳  India (IRDAI Regulated)" },
  { value: "Australia", label: "🇦🇺  Australia (Medicare / Private)" },
  { value: "Canada", label: "🇨🇦  Canada (Provincial / Private)" },
  { value: "European Union", label: "🇪🇺  European Union (Cross-border / Local)" },
];

// Per-country jurisdiction hint shown under the selector
const JURISDICTION_HINT: Record<string, string> = {
  "United States": "ERISA · State Dept. of Insurance · MHPAEA · No Surprises Act",
  "United Kingdom": "NICE Guidelines · NHS Constitution · NHS Complaints Regulations 2009",
  "India": "IRDAI Policyholder Protection Regulations 2017 · Consumer Protection Act",
  "Australia": "PHI Act 2007 · Medicare Benefits Schedule · Private Health Ombudsman",
  "Canada": "Provincial Health Authority · CLHIO OmbudService",
  "European Union": "Directive 2011/24/EU on Cross-Border Healthcare · Local Transposition Laws",
};

// Node definitions for the React Flow graph
const GRAPH_NODES: Node[] = [
  {
    id: "intake",
    position: { x: 30, y: 80 },
    data: { label: "🕵️  Intake\nVision ×3" },
    style: {
      background: "#1e293b", color: "#94a3b8", borderRadius: "10px",
      border: "1px solid #334155", fontSize: "11px", textAlign: "center" as const,
      padding: "10px 14px", whiteSpace: "pre-wrap", lineHeight: "1.4",
      width: 110,
    },
  },
  {
    id: "detective",
    position: { x: 180, y: 80 },
    data: { label: "🔍  Detective\nTools + PubMed" },
    style: {
      background: "#1e293b", color: "#94a3b8", borderRadius: "10px",
      border: "1px solid #334155", fontSize: "11px", textAlign: "center" as const,
      padding: "10px 14px", whiteSpace: "pre-wrap", lineHeight: "1.4",
      width: 120,
    },
  },
  {
    id: "litigator",
    position: { x: 345, y: 80 },
    data: { label: "⚖️  Litigator\nFn-Calling" },
    style: {
      background: "#1e293b", color: "#94a3b8", borderRadius: "10px",
      border: "1px solid #334155", fontSize: "11px", textAlign: "center" as const,
      padding: "10px 14px", whiteSpace: "pre-wrap", lineHeight: "1.4",
      width: 110,
    },
  },
  {
    id: "auditor",
    position: { x: 263, y: 200 },
    data: { label: "📋  Auditor\nCritic Loop" },
    style: {
      background: "#1e293b", color: "#94a3b8", borderRadius: "10px",
      border: "1px solid #334155", fontSize: "11px", textAlign: "center" as const,
      padding: "10px 14px", whiteSpace: "pre-wrap", lineHeight: "1.4",
      width: 110,
    },
  },
];

// ─────────────────────────────────────────────────────────────
// HIPAA SHIELD — Client-side PII redaction / re-hydration
// ─────────────────────────────────────────────────────────────
function anonymizePII(text: string, patientName: string, claimId: string): { sanitizedText: string; map: PIIMap } {
  const piiMap: PIIMap = {};
  let s = text;
  if (patientName.trim()) {
    const rx = new RegExp(patientName.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&"), "gi");
    s = s.replace(rx, "{{PATIENT_A}}");
    piiMap["{{PATIENT_A}}"] = patientName;
  }
  if (claimId.trim()) {
    const rx = new RegExp(claimId.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&"), "gi");
    s = s.replace(rx, "{{CLAIM_A}}");
    piiMap["{{CLAIM_A}}"] = claimId;
  }
  s = s.replace(/(\+?\d{1,2}\s?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}/g, (m) => {
    const t = `{{PHONE_${Math.random().toString(36).substring(2, 6).toUpperCase()}}}`;
    piiMap[t] = m; return t;
  });
  s = s.replace(/\b(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])\/(19|20)\d{2}\b/g, (m) => {
    const t = `{{DOB_${Math.random().toString(36).substring(2, 6).toUpperCase()}}}`;
    piiMap[t] = m; return t;
  });
  return { sanitizedText: s, map: piiMap };
}

function rehydrateAppeal(letter: string, piiMap: PIIMap): string {
  let r = letter;
  for (const [token, real] of Object.entries(piiMap)) r = r.replaceAll(token, real);
  return r;
}

// ─────────────────────────────────────────────────────────────
// PDF GENERATION — browser print dialog
// ─────────────────────────────────────────────────────────────
function downloadAsPDF(text: string, claimId: string): void {
  const body = text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/^([A-Z][A-Z\s\/&\-]{4,})$/gm, "<h2>$1</h2>")
    .replace(/^---+$/gm, "<hr>")
    .replace(/(Source:.*?)(\n|$)/g, '<div class="citation">$1</div>')
    .replace(/^[•\-\*] (.+)$/gm, "<li>$1</li>")
    .replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/>
<title>QLAIMOZA Appeal — ${claimId}</title>
<style>
@page{margin:1in}body{font-family:Georgia,serif;font-size:11pt;line-height:1.7;color:#1a1a1a;max-width:7in;margin:0 auto}
.letterhead{border-bottom:3px solid #1a365d;padding-bottom:14px;margin-bottom:24px}
.letterhead h1{font-size:16pt;color:#1a365d;margin:0 0 4px 0}
h2{font-size:11pt;font-weight:bold;text-transform:uppercase;color:#1a365d;margin:20px 0 6px;border-bottom:1px solid #cbd5e0;padding-bottom:3px}
.citation{background:#f7fafc;border-left:4px solid #4299e1;padding:8px 12px;margin:12px 0;font-size:9.5pt;font-style:italic}
.footer{margin-top:32px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:8pt;color:#888;text-align:center}
</style></head><body>
<div class="letterhead"><h1>QLAIMOZA MEDICAL APPEAL</h1>
<div style="font-size:9pt;color:#555"><strong>Claim:</strong> ${claimId} &nbsp;|&nbsp; <strong>Status:</strong> FORMAL LEVEL-1 APPEAL &nbsp;|&nbsp; <strong>Date:</strong> ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</div></div>
<div><p>${body}</p></div>
<div class="footer">Generated by Qlaimoza Autonomous Appeal Swarm · Not legal advice · Review before submission</div>
</body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (win) { win.onload = () => { win.document.title = `Qlaimoza_Appeal_${claimId}`; setTimeout(() => { win.print(); URL.revokeObjectURL(url); }, 400); }; }
  else { const a = document.createElement("a"); a.href = url; a.download = `Qlaimoza_Appeal_${claimId}.html`; a.click(); URL.revokeObjectURL(url); }
}

// ─────────────────────────────────────────────────────────────
// REACT FLOW — Live Visual Agent State Graph
// ─────────────────────────────────────────────────────────────
function AgentVisualGraph({ steps }: { steps: AgentStep[] }) {
  const agentMap: Record<string, string> = {
    "Intake Agent": "intake",
    "Detective Agent": "detective",
    "Litigator Agent": "litigator",
    "Auditor Agent": "auditor",
  };

  // Determine which node is currently active and which are done
  const activeAgent = [...steps].reverse().find(s => s.status === "running")?.agent ?? "";
  const successAgents = new Set(steps.filter(s => s.status === "success").map(s => s.agent));
  const hasAuditFailed = steps.some(
    s => s.agent === "Auditor Agent" && s.status === "running" &&
      typeof s.message === "string" && s.message.toLowerCase().includes("failed")
  );

  const nodeColor = (nodeId: string, agentName: string): React.CSSProperties => {
    if (agentMap[activeAgent] === nodeId) {
      const activeColors: Record<string, string> = {
        intake: "#2563eb", detective: "#7c3aed",
        litigator: "#059669", auditor: "#d97706",
      };
      return {
        background: activeColors[nodeId] ?? "#3b82f6",
        color: "#fff", border: `2px solid ${activeColors[nodeId] ?? "#3b82f6"}`,
        boxShadow: `0 0 16px ${activeColors[nodeId] ?? "#3b82f6"}66`,
      };
    }
    if (successAgents.has(agentName)) {
      return { background: "#064e3b", color: "#6ee7b7", border: "1px solid #065f46" };
    }
    return { background: "#0f172a", color: "#475569", border: "1px solid #1e293b" };
  };

  const nodes: Node[] = GRAPH_NODES.map(n => {
    const agentName = Object.keys(agentMap).find(k => agentMap[k] === n.id) ?? "";
    return { ...n, style: { ...n.style, ...nodeColor(n.id, agentName) } };
  });

  const edges: Edge[] = [
    {
      id: "e-in-det", source: "intake", target: "detective",
      animated: agentMap[activeAgent] === "detective",
      markerEnd: { type: MarkerType.ArrowClosed, color: "#334155" },
      style: { stroke: agentMap[activeAgent] === "detective" ? "#7c3aed" : "#334155", strokeWidth: 1.5 },
    },
    {
      id: "e-det-lit", source: "detective", target: "litigator",
      animated: agentMap[activeAgent] === "litigator",
      markerEnd: { type: MarkerType.ArrowClosed, color: "#334155" },
      style: { stroke: agentMap[activeAgent] === "litigator" ? "#059669" : "#334155", strokeWidth: 1.5 },
    },
    {
      id: "e-lit-aud", source: "litigator", target: "auditor",
      animated: agentMap[activeAgent] === "auditor",
      markerEnd: { type: MarkerType.ArrowClosed, color: "#334155" },
      style: { stroke: agentMap[activeAgent] === "auditor" ? "#d97706" : "#334155", strokeWidth: 1.5 },
    },
    {
      id: "e-aud-lit-back", source: "auditor", target: "litigator",
      animated: hasAuditFailed,
      label: hasAuditFailed ? "↺ Revision" : "",
      labelStyle: { fill: "#ef4444", fontSize: 10, fontWeight: 700 },
      labelBgStyle: { fill: "#1e293b" },
      style: { stroke: hasAuditFailed ? "#ef4444" : "#1e293b", strokeWidth: hasAuditFailed ? 2 : 0, strokeDasharray: "5 3" },
      markerEnd: { type: MarkerType.ArrowClosed, color: hasAuditFailed ? "#ef4444" : "#1e293b" },
    },
  ];

  return (
    <div style={{ height: 290, width: "100%", borderRadius: 12, overflow: "hidden", border: "1px solid #1e293b", background: "#020617" }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        attributionPosition="bottom-right"
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        panOnDrag={false}
      >
        <Background variant={BackgroundVariant.Dots} color="#1e293b" gap={18} size={1} />
        <Controls showInteractive={false} style={{ background: "#0f172a", border: "1px solid #1e293b" }} />
      </ReactFlow>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// SUB-COMPONENTS — typed sub-components for agent log cards
// ─────────────────────────────────────────────────────────────
function StatusIcon({ status }: { status: AgentStep["status"] }) {
  if (status === "running") return <Loader2 className="w-4 h-4 text-blue-400 animate-spin mt-0.5 shrink-0" />;
  if (status === "success") return <CheckCircle className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />;
  return <AlertCircle className="w-4 h-4 text-rose-500 mt-0.5 shrink-0" />;
}

function WinnerBox({ data }: { data: Record<string, unknown> | undefined }) {
  if (!data) return null;
  const w = data.winner as ParsedWinner | undefined;
  const conf = (data.consensusConfidence as number | undefined) ?? 0;
  if (!w) return null;
  return (
    <div className="mt-2 text-xs bg-slate-900 p-2 rounded border border-slate-700 space-y-0.5">
      <div><span className="text-slate-500">CPT:</span> <span className="font-mono text-blue-300 font-bold">{w.billingCode}</span></div>
      <div><span className="text-slate-500">Procedure:</span> <span className="text-slate-300">{w.procedure}</span></div>
      <div><span className="text-slate-500">Consensus:</span>
        <span className={conf >= 1 ? " text-emerald-400" : conf >= 0.67 ? " text-amber-400" : " text-red-400"}>
          {" "}{(conf * 100).toFixed(0)}%
        </span>
      </div>
    </div>
  );
}

function AuditHistoryBox({ data, open, onToggle }: { data: Record<string, unknown> | undefined; open: boolean; onToggle: () => void }) {
  const history = Array.isArray(data?.auditHistory) ? (data!.auditHistory as string[]) : [];
  if (history.length === 0) return null;
  return (
    <div className="mt-2">
      <button onClick={onToggle} className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-400">
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        Audit history ({history.length} attempt{history.length > 1 ? "s" : ""})
      </button>
      {open && (
        <ul className="mt-1 space-y-0.5">
          {history.map((e, i) => <li key={i} className="text-[10px] text-amber-400 bg-amber-950/20 rounded px-2 py-0.5">{e}</li>)}
        </ul>
      )}
    </div>
  );
}

function AgentCard({ step }: { step: AgentStep }) {
  const [open, setOpen] = useState(false);
  const skipKeys = ["finalAppeal", "hitlQuestion", "policyGuidelines", "winner", "consensusConfidence", "auditHistory"];
  const previewEntries = step.data
    ? Object.entries(step.data).filter(([k, v]) => !skipKeys.includes(k) && typeof v !== "object" && v !== undefined)
    : [];
  const hasWinner = Boolean(step.data?.winner);
  const borderCls = step.status === "running" ? "border-blue-800/40 bg-blue-950/10"
    : step.status === "success" ? "border-slate-800/60 bg-slate-900/40" : "border-red-800/40 bg-red-950/10";
  return (
    <div className={`border rounded-lg p-3 flex items-start gap-2.5 transition-all ${borderCls}`}>
      <StatusIcon status={step.status} />
      <div className="flex-1 min-w-0">
        <h4 className="text-xs font-bold text-slate-300">{step.agent}</h4>
        <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5">{step.message}</p>
        <WinnerBox data={step.data} />
        <AuditHistoryBox data={step.data} open={open} onToggle={() => setOpen(v => !v)} />
        {previewEntries.length > 0 && !hasWinner ? (
          <div className="mt-1.5 text-[10px] bg-slate-950/60 rounded p-1.5 border border-slate-800 space-y-0.5">
            {previewEntries.slice(0, 3).map(([k, v]) => (
              <div key={k}><span className="text-slate-600">{k}:</span> <span className="text-slate-400">{String(v)}</span></div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ScoreBadge({ label, value }: { label: string; value: number }) {
  const cls = value >= 90 ? "text-emerald-400 border-emerald-800/60 bg-emerald-950/30"
    : value >= 70 ? "text-amber-400 border-amber-800/60 bg-amber-950/30" : "text-red-400 border-red-800/60 bg-red-950/30";
  return (
    <div className={`rounded-xl border p-3 text-center ${cls}`}>
      <p className="text-[10px] text-slate-500 mb-0.5">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-[10px] opacity-50">/100</p>
    </div>
  );
}

function DarkPatternPanel({ patterns, score }: { patterns: DarkPattern[]; score: number }) {
  const [open, setOpen] = useState(false);
  const c = score >= 60 ? "text-red-400" : score >= 30 ? "text-amber-400" : "text-emerald-400";
  return (
    <div className="rounded-xl border border-amber-800/30 bg-amber-950/10 p-3">
      <button onClick={() => setOpen(v => !v)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400" />
          <span className="text-sm font-semibold text-amber-300">Dark Pattern Audit</span>
          <span className={`text-sm font-bold ${c}`}>{score}/100</span>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-slate-600" /> : <ChevronDown className="w-4 h-4 text-slate-600" />}
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          {patterns.map((p, i) => (
            <div key={i} className={`rounded-lg p-2.5 border text-xs space-y-1 ${p.severity === "High" ? "bg-red-950/20 border-red-800/30" :
                p.severity === "Medium" ? "bg-amber-950/20 border-amber-800/30" : "bg-slate-900/60 border-slate-700"}`}>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${p.severity === "High" ? "bg-red-950 text-red-400" :
                    p.severity === "Medium" ? "bg-amber-950 text-amber-400" : "bg-slate-800 text-slate-400"}`}>{p.severity}</span>
                <span className="font-semibold text-slate-200">{p.type}</span>
              </div>
              <p className="text-slate-400">{p.description}</p>
              <p className="text-slate-500 italic">→ {p.recommendation}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EvidencePanel({ frameworks, papers }: { frameworks: LegalFramework[]; papers: ClinicalPaper[] }) {
  const [tab, setTab] = useState<"laws" | "papers">("laws");
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
      <div className="flex gap-1">
        {(["laws", "papers"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${tab === t ? "bg-blue-600 text-white shadow-lg shadow-blue-900/40" : "text-slate-400 hover:text-slate-300 hover:bg-slate-800"}`}>
            {t === "laws" ? <><Scale className="w-3 h-3" />Laws ({frameworks.length})</> : <><BookOpen className="w-3 h-3" />Evidence ({papers.length})</>}
          </button>
        ))}
      </div>
      {tab === "laws" && (
        <div className="space-y-2">
          {frameworks.map((fw, i) => (
            <div key={i} className="text-xs bg-slate-950/60 rounded-lg p-2.5 border border-slate-800">
              <p className="font-semibold text-blue-300">{fw.name}</p>
              <p className="text-slate-500 mt-0.5">{fw.citation}</p>
            </div>
          ))}
        </div>
      )}
      {tab === "papers" && (
        <div className="space-y-2">
          {papers.map((p, i) => (
            <div key={i} className="text-xs bg-slate-950/60 rounded-lg p-2.5 border border-slate-800">
              <p className="font-semibold text-emerald-300">"{p.title}"</p>
              <p className="text-slate-500 mt-0.5">{p.journal} · {p.year}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// ZERO-DAY IMMUNIZATION ENGINE (logic code4 upgrade)
// Replaces the static threat feed with an interactive immunization panel.
// logic code5: accepts live threats with isNew flag for slide-in animation.
// ─────────────────────────────────────────────────────────────
function ThreatFeedPanel({ threats }: { threats: (CrowdThreat & { isNew?: boolean })[] }) {
  const [immunizedCodes, setImmunizedCodes] = useState<Set<string>>(new Set());
  const [compilingCode, setCompilingCode] = useState<string | null>(null);
  const [compileLog, setCompileLog] = useState<Record<string, string[]>>({});

  const levelColors: Record<CrowdThreat["threatLevel"], string> = {
    CRITICAL: "text-red-400 bg-red-950/80 border-red-900/60",
    HIGH: "text-orange-400 bg-orange-950/80 border-orange-900/60",
    MODERATE: "text-amber-400 bg-amber-950/80 border-amber-900/60",
  };
  const borderColors: Record<CrowdThreat["threatLevel"], string> = {
    CRITICAL: "border-red-800/40",
    HIGH: "border-orange-800/30",
    MODERATE: "border-amber-800/30",
  };

  const COMPILE_SEQUENCE = [
    "Analysing payer algorithm signature...",
    "Compiling pre-submission assertion rule...",
    "Locking local validation engine...",
    "Shield deployed ✓",
  ];

  const handleImmunize = async (billingCode: string) => {
    if (immunizedCodes.has(billingCode) || compilingCode) return;
    setCompilingCode(billingCode);
    setCompileLog(prev => ({ ...prev, [billingCode]: [] }));
    for (const line of COMPILE_SEQUENCE) {
      await new Promise(r => setTimeout(r, 600));
      setCompileLog(prev => ({
        ...prev,
        [billingCode]: [...(prev[billingCode] ?? []), line],
      }));
    }
    setImmunizedCodes(prev => new Set(Array.from(prev).concat(billingCode)));
    setCompilingCode(null);
  };

  const rule = (code: string): PreSubmissionRule | undefined =>
    compiledLocalRules.find(r => r.billingCode === code);

  return (
    <section className="rounded-2xl border border-slate-800/60 bg-slate-900/50 backdrop-blur-sm p-5 space-y-4 shadow-xl shadow-black/20">
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-red-950/60 border border-red-800/40 flex items-center justify-center shrink-0">
          <Users className="w-4 h-4 text-red-400" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-200">Collective Network Immunization</h2>
          <p className="text-[10px] text-slate-500 mt-0.5">India · US · Global — live payer algorithm changes and pre-submission denial shields</p>
        </div>
        <span className="ml-auto text-[10px] font-semibold px-2 py-1 rounded-full bg-red-950/40 border border-red-800/40 text-red-400 flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse inline-block" />
          {immunizedCodes.size}/{threats.length} IMMUNIZED
        </span>
        <span className="text-[9px] font-mono font-bold px-2 py-1 rounded-full bg-emerald-950/40 border border-emerald-800/40 text-emerald-400 flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping inline-block" />
          WebSocket: Connected
        </span>
      </div>
      {/* Threat + Immunize cards — scrollable, newest on top, old messages preserved below */}
      <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1 scroll-smooth"
        style={{ scrollbarWidth: "thin", scrollbarColor: "#334155 transparent" }}>
        {threats.map((threat, idx) => {
          const immunized = immunizedCodes.has(threat.billingCode);
          const compiling = compilingCode === threat.billingCode;
          const log = compileLog[threat.billingCode] ?? [];
          const matchRule = rule(threat.billingCode);

          return (
            <div key={`${threat.payer}-${threat.billingCode}-${threat.timestamp}-${idx}`} className={`rounded-xl border p-4 space-y-3 transition-all duration-300 ${threat.isNew
                ? "animate-slide-down border-blue-500/60 bg-slate-800/60 shadow-[0_0_14px_rgba(59,130,246,0.25)]"
                : immunized
                  ? "border-emerald-700/50 bg-emerald-950/10 shadow-md shadow-emerald-950/20"
                  : `${borderColors[threat.threatLevel]} bg-slate-950/30`
              }`}>
              {/* Threat header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 shrink-0">
                    {immunized
                      ? <ShieldCheck className="w-5 h-5 text-emerald-400" />
                      : <AlertCircle className={`w-5 h-5 ${threat.threatLevel === "CRITICAL" ? "text-red-400 animate-pulse" : "text-orange-400"}`} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${levelColors[threat.threatLevel]}`}>
                        {threat.threatLevel}
                      </span>
                      <span className="text-xs font-bold text-slate-200">{threat.payer}</span>
                      <span className="text-[10px] font-mono text-slate-400">({threat.state}) CPT {threat.billingCode}</span>
                      <span className="text-[10px] font-mono text-slate-600">{threat.timestamp}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{threat.description}</p>
                  </div>
                </div>

                {/* Immunize button */}
                <button
                  onClick={() => handleImmunize(threat.billingCode)}
                  disabled={immunized || !!compilingCode}
                  className={`shrink-0 flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg border transition-all ${immunized
                      ? "bg-emerald-950/60 text-emerald-400 border-emerald-800/50 cursor-default"
                      : compiling
                        ? "bg-blue-950/60 text-blue-300 border-blue-800/40 cursor-wait"
                        : "bg-blue-600 hover:bg-blue-500 text-white border-transparent shadow shadow-blue-900/40"
                    }`}
                >
                  {compiling
                    ? <><Loader2 className="w-3 h-3 animate-spin" />Compiling…</>
                    : immunized
                      ? <><ShieldCheck className="w-3 h-3" />Immunized</>
                      : <><Shield className="w-3 h-3" />Immunize Local Engine</>}
                </button>
              </div>

              {/* Live compiler animation log */}
              {(compiling || (immunized && log.length > 0)) && (
                <div className="rounded-lg bg-slate-950/80 border border-slate-800/60 p-3 font-mono text-[10px] space-y-1">
                  <p className="text-slate-600 mb-1.5">$ qlaimoza-shield --compile --code={threat.billingCode}</p>
                  {log.map((line, i) => (
                    <div key={i} className={`flex items-center gap-2 ${i === log.length - 1 && compiling ? "text-blue-400" : "text-emerald-400"}`}>
                      <span className="text-slate-700">[{String(i + 1).padStart(2, "0")}]</span>
                      <span>{line}</span>
                    </div>
                  ))}
                  {compiling && <span className="inline-block w-1.5 h-3 bg-blue-400 animate-pulse ml-1" />}
                </div>
              )}

              {/* Active enforced constraint badge */}
              {immunized && matchRule && (
                <div className="rounded-lg bg-emerald-950/20 border border-emerald-800/30 p-2.5 flex items-start gap-2">
                  <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-[10px] font-mono space-y-0.5">
                    <p className="text-emerald-300 font-bold">SHIELD ACTIVE — Pre-Submission Validator Locked</p>
                    <p className="text-slate-400">{matchRule.enforcedConstraint}</p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Summary footer */}
      <div className="rounded-xl bg-slate-950/50 border border-slate-800/50 p-3 text-[11px] text-slate-500">
        💡 <strong className="text-slate-400">Zero-Day Protection:</strong> Immunized codes inject mandatory documentation checks into the pre-submission pipeline, preventing auto-denials before they occur.
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────
// FINTECH FACTORING DESK PANEL — FedNow Instant Wire Ledger
// (logic code4 upgrade) Self-contained: owns modal state.
// logic code5: Bloomberg-style live liquidity ticker added.
// ─────────────────────────────────────────────────────────────
function FactoringDeskPanel({
  arbitrageClaims,
  factoringOffers,
  globalLiquidity,
  liquidityFlash,
}: {
  arbitrageClaims: ClaimAudit[];
  factoringOffers: FactoringOffer[];
  globalLiquidity: number;
  liquidityFlash: boolean;
}) {
  const [activeOffer, setActiveOffer] = useState<FactoringOffer | null>(null);
  const [wireStep, setWireStep] = useState(-1);   // -1 = modal closed
  const [receipt, setReceipt] = useState<SettlementReceipt | null>(null);

  const confidenceColors: Record<FactoringOffer["lenderConfidence"], string> = {
    HIGH: "text-emerald-400",
    MEDIUM: "text-amber-400",
    LOW: "text-red-400",
  };

  const openWireFlow = async (offer: FactoringOffer) => {
    setActiveOffer(offer);
    setReceipt(null);
    setWireStep(0);
    for (let i = 1; i <= BANKING_STEPS.length; i++) {
      await new Promise(r => setTimeout(r, 900));
      setWireStep(i);
    }
    setReceipt(generateSettlementReceipt(offer.claimId, offer.liquidityAdvance, offer.factoringFee));
  };

  const closeModal = () => { setWireStep(-1); setActiveOffer(null); setReceipt(null); };

  return (
    <>
      <section className="rounded-2xl border border-slate-800/60 bg-slate-900/50 backdrop-blur-sm p-5 space-y-5 shadow-xl shadow-black/20">
        {/* Header */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-950/60 border border-emerald-800/40 flex items-center justify-center shrink-0">
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-200">Institutional Factoring &amp; Settlement</h2>
            <p className="text-[10px] text-slate-500 mt-0.5">India (IMPS/UPI · NBFC) &amp; Global (FedNow) — convert high-probability denials into immediate liquidity · 85% advance · 2.5% fee</p>
          </div>
        </div>

        {/* Bloomberg-style live liquidity ticker (logic code5) */}
        <div className="rounded-xl bg-slate-950/80 border border-slate-800/60 p-4 flex items-center justify-between shadow-inner">
          <div>
            <h3 className="text-[10px] font-bold text-slate-500 tracking-widest uppercase">Available Institutional Liquidity</h3>
            <p className={`text-2xl font-mono font-bold mt-1 transition-all ${liquidityFlash ? "animate-tick-flash text-emerald-300" : "text-emerald-400"}`}>
              {formatCurrency(globalLiquidity)}
            </p>
          </div>
          <div className="text-right">
            <h3 className="text-[10px] font-bold text-slate-500 tracking-widest uppercase">Network Clearing Rate</h3>
            <p className="text-lg font-mono font-bold text-slate-200 mt-1 flex items-center justify-end gap-2">
              <Activity className="w-4 h-4 text-emerald-400 animate-pulse" /> 842 ms
            </p>
          </div>
        </div>

        {/* Arbitrage decision matrix */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Claim Decision Matrix (EV = Value × Overturn% − Labor)</h3>
          <div className="overflow-x-auto rounded-xl border border-slate-800/60">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-500 bg-slate-950/60">
                  <th className="py-2.5 px-3">Claim ID</th>
                  <th className="py-2.5 px-3">Payer</th>
                  <th className="py-2.5 px-3">Value</th>
                  <th className="py-2.5 px-3">Overturn%</th>
                  <th className="py-2.5 px-3">Est. ROI</th>
                  <th className="py-2.5 px-3">Signal</th>
                </tr>
              </thead>
              <tbody>
                {arbitrageClaims.map((claim, idx) => (
                  <tr key={idx} className="border-b border-slate-800/50 hover:bg-slate-800/20 transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-slate-300 font-mono">{claim.claimId}</td>
                    <td className="py-2.5 px-3 text-slate-400">{claim.payerName}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{formatCurrency(claim.claimValue)}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{(claim.historicalOverturnRate * 100).toFixed(0)}%</td>
                    <td className={`py-2.5 px-3 font-mono font-bold ${claim.expectedROI > 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {formatCurrency(claim.expectedROI)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${claim.recommendation === "FIGHT"
                          ? "bg-emerald-950/60 text-emerald-400 border-emerald-800/50"
                          : "bg-slate-800/60 text-slate-500 border-slate-700/50"
                        }`}>{claim.recommendation}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-slate-600 italic">💡 Focus human resources on FIGHT rows. Ignore low-yield denials to optimise administrative overhead.</p>
        </div>

        {/* Liquidity offers */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Immediate Liquidity Offers</h3>
          <div className="space-y-3">
            {factoringOffers.map((offer, idx) => (
              <div key={idx} className="rounded-xl border border-slate-800/50 bg-slate-950/40 p-4 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-200 font-mono">{offer.claimId}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${offer.lenderConfidence === "HIGH"
                        ? "bg-emerald-950/60 text-emerald-400 border-emerald-800/40"
                        : offer.lenderConfidence === "MEDIUM"
                          ? "bg-amber-950/60 text-amber-400 border-amber-800/40"
                          : "bg-red-950/60 text-red-400 border-red-800/40"
                      }`}>{offer.lenderConfidence} CONFIDENCE</span>
                  </div>
                  <div className="text-[11px] text-slate-500 space-y-0.5">
                    <div>Claim Value: <span className="text-slate-300 font-mono">{formatCurrency(offer.value)}</span></div>
                    <div>Recoverability: <span className={`font-mono font-bold ${confidenceColors[offer.lenderConfidence]}`}>{offer.recoverabilityScore}%</span></div>
                    <div>Fee (2.5%): <span className="text-rose-400 font-mono">−{formatCurrency(offer.factoringFee)}</span></div>
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-2">
                  <div>
                    <p className="text-[10px] text-slate-500">85% Advance</p>
                    <p className="text-base font-bold text-slate-100 font-mono">{formatCurrency(offer.liquidityAdvance)}</p>
                    <p className="text-[10px] text-emerald-400">Net: {formatCurrency(offer.netSettlement)}</p>
                  </div>
                  <div className="flex gap-2">
                    {/* MotherDuck BI Audit — pre-factoring diligence */}
                    <button
                      onClick={() => openBIAnalytics(offer.claimId)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 text-purple-400 hover:text-purple-300 transition-all"
                      title="Review MotherDuck Analytics before factoring"
                    >
                      <Database className="w-3 h-3" /> Audit
                    </button>
                    {/* FedNow Wire Request */}
                    <button
                      onClick={() => openWireFlow(offer)}
                      disabled={wireStep >= 0}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-50 text-white transition-all shadow shadow-emerald-900/30"
                    >
                      <CreditCard className="w-3 h-3" /> Request Wire
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FEDNOW GLASSMORPHISM WIRE LEDGER MODAL ───────────────── */}
      {wireStep >= 0 && activeOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="relative w-full max-w-md rounded-2xl border border-slate-700/60 bg-slate-900/90 shadow-2xl shadow-black/60 p-6 space-y-5 overflow-hidden">
            {/* Glow accent */}
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-emerald-500/5 blur-3xl" />
              <div className="absolute -bottom-20 -left-20 w-56 h-56 rounded-full bg-blue-500/5 blur-3xl" />
            </div>

            {/* Modal header */}
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-4">
              <div className="flex items-center gap-2.5">
                <Cpu className="w-5 h-5 text-emerald-400 animate-pulse" />
                <div>
                  <h3 className="text-sm font-bold text-slate-100 font-mono tracking-tight">IMPS / UPI / FedNow Liquid Escrow Settlement</h3>
                  <p className="text-[10px] text-slate-500">Claim {activeOffer.claimId} · {formatCurrency(activeOffer.liquidityAdvance)} advance</p>
                </div>
              </div>
              <button
                onClick={closeModal}
                className="text-slate-500 hover:text-slate-300 text-xs font-mono font-bold px-2 py-1 rounded border border-slate-700/50 hover:border-slate-600 transition-colors"
              >
                [CLOSE]
              </button>
            </div>

            {/* Live transaction step sequence */}
            <div className="space-y-3.5">
              {BANKING_STEPS.map((label, idx) => {
                const done = wireStep > idx;
                const processing = wireStep === idx;
                return (
                  <div key={idx} className="flex items-center gap-3 text-xs">
                    <div className="shrink-0 w-5 h-5 flex items-center justify-center">
                      {done
                        ? <CheckCircle className="w-4.5 h-4.5 text-emerald-400 w-5 h-5" />
                        : processing
                          ? <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                          : <div className="w-4 h-4 rounded-full border border-slate-700 bg-slate-950" />}
                    </div>
                    <span className={
                      done ? "text-slate-300 font-medium" :
                        processing ? "text-emerald-400 font-bold" :
                          "text-slate-600"
                    }>{label}</span>
                    {done && <span className="ml-auto text-[10px] font-mono text-emerald-600">✓ OK</span>}
                  </div>
                );
              })}
            </div>

            {/* Settlement receipt — renders after all steps complete */}
            {receipt && (
              <div className="rounded-xl border border-dashed border-emerald-700/50 bg-emerald-950/10 p-4 space-y-3 font-mono text-xs">
                {/* Receipt header */}
                <div className="flex items-center justify-between border-b border-emerald-900/40 pb-2.5">
                  <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                    <CheckCircle className="w-4 h-4" />
                    TRANSFER CLEARED
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-emerald-300">
                    <span className="w-2 h-2 bg-emerald-400 rounded-full animate-ping" />
                    FEDNOW_WIRE_DIRECT
                  </div>
                </div>

                {/* Receipt fields */}
                <div className="space-y-1.5 text-[11px]">
                  {[
                    ["Transaction ID", receipt.transactionId],
                    ["Wire Protocol", receipt.wireProtocol],
                    ["Routing Number", receipt.routingTransitNumber],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <span className="text-slate-500">{k}:</span>
                      <span className="text-slate-200 text-right break-all">{v}</span>
                    </div>
                  ))}
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Allocated Principal:</span>
                    <span className="text-slate-200">{formatCurrency(receipt.allocatedPrincipal)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Factoring Fee (2.5%):</span>
                    <span className="text-rose-400">−{formatCurrency(receipt.escrowFee)}</span>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-emerald-900/40 pt-1.5 font-bold">
                    <span className="text-emerald-400">Cleared Settlement:</span>
                    <span className="text-emerald-300 text-base">{formatCurrency(receipt.clearedFunds)}</span>
                  </div>
                  <div className="text-[9px] text-slate-600 break-all border-t border-slate-800/40 pt-2">
                    <strong className="text-slate-500">Digital Sig:</strong> {receipt.digitalSignature}
                  </div>
                </div>

                {/* Receipt actions */}
                <div className="flex gap-2 justify-end pt-1">
                  <button
                    onClick={() => {
                      if (!receipt) return;
                      const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `Settlement_Receipt_${receipt.transactionId}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors border border-slate-700/50"
                  >
                    <Download className="w-3 h-3" /> Save Receipt
                  </button>
                  <button
                    onClick={() => {
                      if (activeOffer) openBIAnalytics(activeOffer.claimId);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shadow shadow-emerald-900/30">
                    <ExternalLink className="w-3 h-3" /> View Ledger
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// GAPS WAR-ROOM LOG (logic code4)
// Displays adversarial loop rounds inline in the operation log
// ─────────────────────────────────────────────────────────────
function GAPSWarRoomLog({ adversarialLog, gapsRounds, loopholeClosed }: {
  adversarialLog: string[];
  gapsRounds: number;
  loopholeClosed: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (adversarialLog.length === 0 && gapsRounds === 0) return null;
  return (
    <div className="rounded-xl border border-red-900/30 bg-red-950/10 p-3 space-y-2">
      <button onClick={() => setOpen(v => !v)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4 text-red-400" />
          <span className="text-xs font-bold text-red-300">GAPS War-Room Log</span>
          <span className="text-[10px] text-slate-500">{gapsRounds} round{gapsRounds !== 1 ? "s" : ""}</span>
          {loopholeClosed && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-400">
              ✓ HARDENED
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-3.5 h-3.5 text-slate-600" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-600" />}
      </button>
      {open && adversarialLog.length > 0 && (
        <div className="space-y-2 mt-1">
          {adversarialLog.map((entry, i) => (
            <div key={i} className="bg-slate-950/60 border border-red-950 rounded-lg p-2.5 text-[10px] font-mono text-red-300 whitespace-pre-wrap leading-relaxed">
              {entry}
            </div>
          ))}
        </div>
      )}
      {open && adversarialLog.length === 0 && (
        <p className="text-[11px] text-emerald-400 italic">Payer Bot found no loopholes on the first pass.</p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MCP STATUS BADGE — shows which MCP integrations are active
// ─────────────────────────────────────────────────────────────
function MCPBadge({ icon: Icon, label, active }: { icon: React.ElementType; label: string; active: boolean }) {
  return (
    <div className={`flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-full border transition-all ${active
        ? "bg-blue-950/50 border-blue-700/50 text-blue-300"
        : "bg-slate-900/50 border-slate-700/40 text-slate-600"
      }`}>
      <Icon className="w-2.5 h-2.5" />
      {label}
      <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-blue-400 animate-pulse" : "bg-slate-600"}`} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN DASHBOARD
// ─────────────────────────────────────────────────────────────
export default function QlaimozaDashboard() {
  // Global
  const [apiKey, setApiKey] = useState(process.env.NEXT_PUBLIC_GEMINI_API_KEY ?? "");
  const [patientName, setPatientName] = useState("Alexander Mercer");
  const [claimId, setClaimId] = useState("CLM-9821-X");
  const [clinicalNotes, setClinicalNotes] = useState(
    "Patient presenting with progressive leg numbness and acute foot drop (neurological deficit). Physician ordered emergent lumbar MRI (CPT 72148), ICD-10 M54.41. Physical therapy contraindicated due to immediate risk of irreversible nerve damage per Dr. Sarah Chen, MD."
  );
  const [patientState, setPatientState] = useState("CA");
  const [planType, setPlanType] = useState("Employer Group Plan");
  const [country, setCountry] = useState("United States");

  // Image
  const [image, setImage] = useState<string | null>(null);
  const [imageFileName, setImageFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pipeline
  const [currentTab, setCurrentTab] = useState<PipelineTab>("intake");
  const [loading, setLoading] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);

  // Verification
  const [verifiedProcedure, setVerifiedProcedure] = useState("");
  const [verifiedCode, setVerifiedCode] = useState("");
  const [verifiedReason, setVerifiedReason] = useState("");
  const [verifiedDiagnosis, setVerifiedDiagnosis] = useState("");
  const [verifiedInsurer, setVerifiedInsurer] = useState("");
  const [verifiedPolicyNumber, setVerifiedPolicyNumber] = useState("");
  const [verifiedDenialDate, setVerifiedDenialDate] = useState("");
  const [consensusConfidence, setConsensusConfidence] = useState<number | null>(null);
  const [hitlQuestion, setHitlQuestion] = useState<string | null>(null);
  const [hitlAnswer, setHitlAnswer] = useState("");

  // Generation
  const [finalOutput, setFinalOutput] = useState<string | null>(null);
  const [auditScore, setAuditScore] = useState<number | null>(null);
  const [programmaticScore, setProgrammaticScore] = useState<number | null>(null);
  const [auditFeedback, setAuditFeedback] = useState("");
  const [assertionAttempts, setAssertionAttempts] = useState(0);
  const [legalFrameworks, setLegalFrameworks] = useState<LegalFramework[]>([]);
  const [clinicalPapers, setClinicalPapers] = useState<ClinicalPaper[]>([]);
  const [darkPatterns, setDarkPatterns] = useState<DarkPattern[]>([]);
  const [darkScore, setDarkScore] = useState(0);
  const [copied, setCopied] = useState(false);
  const [policyGuidelinesCache, setPolicyGuidelinesCache] = useState("");

  // P2P Negotiation
  const [p2pLoading, setP2pLoading] = useState(false);
  const [p2pSheet, setP2pSheet] = useState<string | null>(null);
  const [showP2P, setShowP2P] = useState(false);

  // ── logic code4: Dashboard tab routing ──────────────────────
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>("pipeline");

  // ── logic code4: Fintech / Arbitrage state ──────────────────
  const [arbitrageClaims, setArbitrageClaims] = useState<ClaimAudit[]>([]);
  const [factoringOffers, setFactoringOffers] = useState<FactoringOffer[]>([]);

  // ── logic code4: GAPS state ──────────────────────────────────
  const [adversarialLog, setAdversarialLog] = useState<string[]>([]);
  const [gapsRounds, setGapsRounds] = useState(0);
  const [loopholeClosed, setLoopholeClosed] = useState(false);

  // ── logic code4: GAPS config in appeal panel ────────────────
  const [selectedState, setSelectedState] = useState("California");
  const [useAmbient, setUseAmbient] = useState(true);

  // ── logic code5: Live telemetry state ───────────────────────
  const [liveThreats, setLiveThreats] = useState<(CrowdThreat & { isNew: boolean })[]>(
    activeNetworkThreats.map(t => ({ ...t, isNew: false }))
  );
  const [globalLiquidity, setGlobalLiquidity] = useState(14_230_500.50);
  const [liquidityFlash, setLiquidityFlash] = useState(false);

  // ── logic code5: P2P Co-Pilot state ─────────────────────────
  const [isCallActive, setIsCallActive] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState<{ speaker: string; text: string }[]>([]);
  const [aiRebuttal, setAiRebuttal] = useState<string | null>(null);
  const p2pTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Omni-channel selector: "live" | "email" | "portal"
  const [p2pChannel, setP2pChannel] = useState<"live" | "email" | "portal">("live");

  // ── Live Agent State Graph collapse toggle (all non-enterprise tabs) ──────
  const [graphCollapsed, setGraphCollapsed] = useState(false);

  // ── Google OAuth session state ───────────────────────────────
  const [userSession, setUserSession] = useState<{ authenticated: boolean; email?: string }>({ authenticated: false });
  const [workspaceLoading, setWorkspaceLoading] = useState<string | null>(null);

  // ── logic code6: Silent Underpayment Hunter state ───────────
  const [disputedClaims, setDisputedClaims] = useState<Set<string>>(new Set());
  const [disputingClaim, setDisputingClaim] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // Mission Control Dispatch state
  const [ediDispatching, setEdiDispatching] = useState(false);
  const [faxDispatching, setFaxDispatching] = useState(false);
  const [chartPushing, setChartPushing] = useState(false);
  const [ediSent, setEdiSent] = useState(false);
  const [faxSent, setFaxSent] = useState(false);
  const [chartSent, setChartSent] = useState(false);

  // ── Enterprise Command Center state (v5) ────────────────────
  type Jurisdiction = "US" | "India";
  const [jurisdiction, setJurisdiction] = useState<Jurisdiction>("India");
  const [enterpriseClaims, setEnterpriseClaims] = useState<EnterpriseClaim[]>(ENTERPRISE_CLAIMS["India"]);
  const [selectedEntClaim, setSelectedEntClaim] = useState<EnterpriseClaim | null>(ENTERPRISE_CLAIMS["India"][0] ?? null);
  const [entPipelineLogs, setEntPipelineLogs] = useState<{ phase: string; status: string; message: string; data?: unknown }[]>([]);
  const [entFinalAppeal, setEntFinalAppeal] = useState<string | null>(null);
  const [entProcessing, setEntProcessing] = useState(false);
  const [entCalibration, setEntCalibration] = useState<{ score: number; factors: { factor: string; impact: number; positive: boolean }[] } | null>(null);
  const [entGovernance, setEntGovernance] = useState<GovernanceMetadata | null>(ACTIVE_GOVERNANCE["India"]);
  const [entFhirBundle, setEntFhirBundle] = useState<FHIRClaimBundle | null>(null);
  const [entApproved, setEntApproved] = useState(false);
  const [entPreventNotes, setEntPreventNotes] = useState("");
  const [entActiveTab, setEntActiveTab] = useState<"recover" | "prevent" | "lab">("recover");
  // Collapsible System Overwatch sidebar for Enterprise OS (auto-opens on pipeline, auto-collapses on tab change)
  // Default true so the Live Agent State Graph is visible when first entering Enterprise OS
  const [isEntOverwatchOpen, setIsEntOverwatchOpen] = useState(true);
  const [entGraphPhase, setEntGraphPhase] = useState("Idle");

  const logEndRef = useRef<HTMLDivElement>(null);

  // Auto-populate API key from env on mount
  useEffect(() => {
    const envKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (envKey && !apiKey) setApiKey(envKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // logic code4 — seed arbitrage + factoring tables on mount
  useEffect(() => {
    const claims = calculateClaimArbitrage(SAMPLE_DENIALS);
    setArbitrageClaims(claims);
    const offers = claims.map(c =>
      evaluateFactoringOffer(c.claimId, c.claimValue, c.historicalOverturnRate)
    );
    setFactoringOffers(offers);
  }, []);

  // ── Google OAuth: check session status on mount ──────────────
  useEffect(() => {
    fetch("/api/auth/status")
      .then((res) => res.json())
      .then((data) => setUserSession(data))
      .catch(() => console.log("Offline auth status fallback."));
  }, []);

  /** Redirect user to Google OAuth consent screen */
  const handleGoogleLogin = () => {
    window.location.href = "/api/auth/google";
  };

  /**
   * Dispatch appeal document to Google Workspace (Gmail / Drive / Docs).
   * Uses the /api/workspace route which auto-detects OAuth cookie → service
   * account → simulator, in that priority order.
   */
  const handleWorkspaceAction = async (type: "gmail" | "drive" | "docs") => {
    const textToPush =
      finalOutput ||
      `Aegis Appeal Document\nPatient Name: ${patientName}\nClaim ID: ${claimId}`;
    setWorkspaceLoading(type);
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionType: type,
          documentText: textToPush,
          metadata: { patientName, claimId, verifiedProvider: verifiedInsurer },
        }),
      });
      const result = await response.json();
      if (result.success) {
        if (result.isSimulated) {
          alert(`Success! [Workspace Sandbox Mode]:\n${result.message}`);
        } else if (result.data?.destinationUrl) {
          window.open(result.data.destinationUrl, "_blank");
        } else {
          alert("Action executed successfully.");
        }
      } else {
        alert(`API Error: ${result.error}`);
      }
    } catch {
      alert("Network exception communicating with Google API integrations.");
    } finally {
      setWorkspaceLoading(null);
    }
  };

  // ── Enterprise Overwatch: reset to expanded when entering, collapse when leaving
  useEffect(() => {
    if (dashboardTab === "enterprise") {
      setIsEntOverwatchOpen(true);
    } else {
      setIsEntOverwatchOpen(false);
    }
  }, [dashboardTab]);

  // ── logic code5 — heartbeat engine: financial ticker + live threat network
  useEffect(() => {
    // 1. Bloomberg-style liquidity ticker — updates every 1.5 s
    const financialTicker = setInterval(() => {
      setGlobalLiquidity(prev => prev + (Math.random() * 5000 - 2000));
      setLiquidityFlash(true);
      setTimeout(() => setLiquidityFlash(false), 420);
    }, 1500);

    // 2. Threat network — drops a new threat every 8-15 s (60% probability)
    const threatNetwork = setInterval(() => {
      if (Math.random() > 0.4) {
        setLiveThreats(prev => {
          const incoming = generateRandomThreat();
          // Age existing threats, cap list at 12, keep all visible via scroll
          return [incoming, ...prev.map(t => ({ ...t, isNew: false }))].slice(0, 12);
        });
      }
    }, 8000);

    return () => {
      clearInterval(financialTicker);
      clearInterval(threatNetwork);
    };
  }, []);

  // ── Enterprise Decision Pipeline executor ───────────────────
  const runEnterprisePipeline = async (claim: EnterpriseClaim) => {
    if (!apiKey.trim()) { alert("Please enter your Gemini API Key."); return; }
    setEntProcessing(true);
    // Auto-open the Overwatch sidebar so the user sees the live graph & logs
    setIsEntOverwatchOpen(true);
    setEntGraphPhase("1. Rule Check");
    setEntPipelineLogs([]);
    setEntFinalAppeal(null);
    setEntCalibration(null);
    setEntApproved(false);
    const fhir = generateFHIRBundle(claim.patientName, claim.id, claim.cptCode, claim.payer);
    setEntFhirBundle(fhir);
    try {
      const resp = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey,
          claim: { ...claim, fhirVerified: true },
          jurisdiction,
          selectedState: jurisdiction === "India" ? "Madhya Pradesh" : "California",
        }),
      });
      if (!resp.body) return;
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (!raw) continue;
          try {
            const parsed = JSON.parse(raw) as { phase: string; status: string; message: string; data?: { finalAppeal?: string; calibration?: { score: number; factors: { factor: string; impact: number; positive: boolean }[] }; auditLogEntry?: { governance: GovernanceMetadata } } };
            setEntPipelineLogs(prev => [...prev.filter(l => l.phase !== parsed.phase), parsed]);
            setEntGraphPhase(parsed.phase);
            if (parsed.phase === "4. Complete" && parsed.status === "success" && parsed.data) {
              if (parsed.data.finalAppeal) setEntFinalAppeal(parsed.data.finalAppeal);
              if (parsed.data.calibration) setEntCalibration(parsed.data.calibration);
              if (parsed.data.auditLogEntry) setEntGovernance(parsed.data.auditLogEntry.governance);
            }
          } catch { /* skip malformed line */ }
        }
      }
    } catch (e) { console.error(e); }
    finally { setEntProcessing(false); }
  };

  const scrollLog = useCallback(() => {
    setTimeout(() => logEndRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
  }, []);

  const upsertStep = useCallback((parsed: AgentStep) => {
    setSteps(prev => {
      const isError = parsed.status === "error";
      const idx = prev.findIndex(s => s.agent === parsed.agent);
      let nextSteps = [...prev];
      if (idx > -1) {
        nextSteps[idx] = parsed;
      } else {
        nextSteps.push(parsed);
      }
      if (isError) {
        // Abort the spinner on all other active agents so the UI doesn't hang in a "running" state
        nextSteps = nextSteps.map(s =>
          s.agent !== parsed.agent && s.status === "running"
            ? { ...s, status: "error", message: `Pipeline aborted due to ${parsed.agent} failure.` }
            : s
        );
      }
      return nextSteps;
    });
    scrollLog();
  }, [scrollLog]);

  const readSSE = useCallback(async (response: Response, onStep: (s: AgentStep) => void) => {
    if (!response.body) return;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const raw = line.slice(6).trim();
        if (!raw) continue;
        try { onStep(JSON.parse(raw) as AgentStep); } catch { /* skip */ }
      }
    }
  }, []);

  const [autoExtracting, setAutoExtracting] = useState(false);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFileName(file.name);
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      setImage(dataUrl);
      // Auto-trigger intake immediately after upload if API key is available
      if (apiKey.trim()) {
        autoRunIntake(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  /**
   * Auto-intake: fires immediately after image is loaded without requiring button click.
   * Populates all verification fields as soon as extraction completes.
   */
  const autoRunIntake = async (dataUrl: string) => {
    setAutoExtracting(true);
    setSteps([]);
    setFinalOutput(null); setAuditScore(null); setProgrammaticScore(null);
    setAuditFeedback(""); setAssertionAttempts(0);
    setLegalFrameworks([]); setClinicalPapers([]); setDarkPatterns([]); setDarkScore(0);
    setAdversarialLog([]); setGapsRounds(0); setLoopholeClosed(false);

    const mimeType = dataUrl.startsWith("data:application/pdf") ? "application/pdf" : "image/jpeg";
    try {
      const resp = await fetch("/api/appeal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType, apiKey }),
      });
      await readSSE(resp, (parsed) => {
        upsertStep(parsed);
        if (parsed.agent === "Intake Agent" && parsed.status === "success" && parsed.data?.winner) {
          const w = parsed.data.winner as ParsedWinner;
          // Auto-fill ALL extractable fields
          if (w.procedure?.trim()) setVerifiedProcedure(w.procedure);
          if (w.billingCode?.trim()) setVerifiedCode(w.billingCode);
          if (w.denialReason?.trim()) setVerifiedReason(w.denialReason);
          if (w.diagnosisCode?.trim()) setVerifiedDiagnosis(w.diagnosisCode);
          if (w.patientName?.trim()) setPatientName(w.patientName);
          if (w.claimId?.trim()) setClaimId(w.claimId);
          if (w.insuranceProvider?.trim()) setVerifiedInsurer(w.insuranceProvider);
          else if (w.insurer?.trim()) setVerifiedInsurer(w.insurer);
          if (w.policyNumber?.trim()) setVerifiedPolicyNumber(w.policyNumber);
          if (w.denialDate?.trim()) setVerifiedDenialDate(w.denialDate);
          setConsensusConfidence(typeof parsed.data.consensusConfidence === "number" ? parsed.data.consensusConfidence : null);
          setCurrentTab("verification");
        }
      });
    } catch (e) {
      upsertStep({ agent: "System", status: "error", message: e instanceof Error ? e.message : "Auto-extraction failed." });
    } finally {
      setAutoExtracting(false);
    }
  };

  // ── Intake Phase ────────────────────────────────────────────
  const executeIntakePhase = async () => {
    if (!apiKey.trim()) { alert("Please enter your Gemini API Key."); return; }
    if (!image) { alert("Please upload a denial letter image first."); return; }
    setLoading(true); setSteps([]);
    setFinalOutput(null); setAuditScore(null); setProgrammaticScore(null);
    setAuditFeedback(""); setAssertionAttempts(0);
    setLegalFrameworks([]); setClinicalPapers([]); setDarkPatterns([]); setDarkScore(0);
    setConsensusConfidence(null); setHitlQuestion(null); setHitlAnswer("");
    setP2pSheet(null); setShowP2P(false);
    try {
      const resp = await fetch("/api/appeal", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: image, clinicalNotes, apiKey }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await readSSE(resp, (parsed) => {
        upsertStep(parsed);
        if (parsed.agent === "Intake Agent" && parsed.status === "success" && parsed.data?.winner) {
          const w = parsed.data.winner as ParsedWinner;
          setVerifiedProcedure(w.procedure ?? "");
          setVerifiedCode(w.billingCode ?? "");
          setVerifiedReason(w.denialReason ?? "");
          setVerifiedDiagnosis(w.diagnosisCode ?? "");
          // Auto-populate patient identity fields if Gemini extracted them
          if (w.patientName?.trim()) setPatientName(w.patientName);
          if (w.claimId?.trim()) setClaimId(w.claimId);
          if (w.insuranceProvider?.trim()) setVerifiedInsurer(w.insuranceProvider);
          else if (w.insurer?.trim()) setVerifiedInsurer(w.insurer);
          setVerifiedPolicyNumber(w.policyNumber ?? "");
          setVerifiedDenialDate(w.denialDate ?? "");
          setConsensusConfidence(typeof parsed.data.consensusConfidence === "number" ? parsed.data.consensusConfidence : null);
          setCurrentTab("verification");
        }
      });
    } catch (e) {
      upsertStep({ agent: "System", status: "error", message: e instanceof Error ? e.message : "Network error." });
    } finally { setLoading(false); }
  };

  // ── Generation Phase ─────────────────────────────────────────
  const executeGenerationPhase = async () => {
    if (!verifiedCode.trim()) { alert("Billing code is required."); return; }
    if (!verifiedProcedure.trim()) { alert("Procedure name is required."); return; }
    setLoading(true); setFinalOutput(null); setCurrentTab("generation");
    resetDispatch();
    const { sanitizedText: anonymizedNotes, map: localPiiMap } = anonymizePII(clinicalNotes, patientName, claimId);
    try {
      const resp = await fetch("/api/appeal", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey,
          patientName: "{{PATIENT_A}}",
          claimId: "{{CLAIM_A}}",
          clinicalNotes: anonymizedNotes,
          // logic code4 — pass GAPS config at top level too (route reads from both places)
          selectedState,
          useAmbient,
          verificationData: {
            procedure: verifiedProcedure, billingCode: verifiedCode,
            denialReason: verifiedReason, diagnosisCode: verifiedDiagnosis,
            insurer: verifiedInsurer, policyNumber: verifiedPolicyNumber,
            denialDate: verifiedDenialDate, patientState, country, planType,
            hitlAnswer: hitlAnswer.trim() || undefined,
            // also embed in verificationData so route fallback works
            selectedState,
            useAmbient,
          },
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await readSSE(resp, (parsed) => {
        upsertStep(parsed);
        if (parsed.agent === "Detective Agent" && parsed.status === "success" && parsed.data) {
          const d = parsed.data;
          if (Array.isArray(d.legalFrameworks)) setLegalFrameworks(d.legalFrameworks as LegalFramework[]);
          if (Array.isArray(d.clinicalPapers)) setClinicalPapers(d.clinicalPapers as ClinicalPaper[]);
          if (typeof d.policyGuidelines === "string") setPolicyGuidelinesCache(d.policyGuidelines);
          if (d.darkPatternReport) {
            const dr = d.darkPatternReport as { patterns: DarkPattern[]; score: number };
            setDarkPatterns(dr.patterns ?? []); setDarkScore(dr.score ?? 0);
          }
          if (d.hitlQuestion) setHitlQuestion(d.hitlQuestion as string);
        }
        if (parsed.agent === "Auditor Agent" && (parsed.status === "success" || parsed.status === "error") && parsed.data) {
          const d = parsed.data;
          if (typeof d.finalAppeal === "string") {
            const hydrated = rehydrateAppeal(d.finalAppeal, localPiiMap);
            const restored = rehydrateAppeal(hydrated, { "{{PATIENT_A}}": patientName, "{{CLAIM_A}}": claimId });
            setFinalOutput(restored);
          }
          if (typeof d.auditScore === "number") setAuditScore(d.auditScore);
          if (typeof d.programmaticScore === "number") setProgrammaticScore(d.programmaticScore);
          if (typeof d.feedback === "string") setAuditFeedback(d.feedback);
          if (typeof d.assertionAttempts === "number") setAssertionAttempts(d.assertionAttempts);
          if (Array.isArray(d.legalFrameworks)) setLegalFrameworks(d.legalFrameworks as LegalFramework[]);
          if (Array.isArray(d.clinicalPapers)) setClinicalPapers(d.clinicalPapers as ClinicalPaper[]);
          // logic code4 — GAPS telemetry
          if (Array.isArray(d.adversarialLog)) setAdversarialLog(d.adversarialLog as string[]);
          if (typeof d.gapsRounds === "number") setGapsRounds(d.gapsRounds);
          if (typeof d.loopholeClosed === "boolean") setLoopholeClosed(d.loopholeClosed);
        }
      });
    } catch (e) {
      upsertStep({ agent: "System", status: "error", message: e instanceof Error ? e.message : "Network error." });
    } finally { setLoading(false); }
  };

  // ── logic code4: Fintech Factoring Handler (now handled inside FactoringDeskPanel) ──

  // ── logic code5: P2P Co-Pilot handlers ──────────────────────
  const startP2PCall = () => {
    setIsCallActive(true);
    setLiveTranscript([]);
    setAiRebuttal(null);

    // Clear any previous timers
    p2pTimersRef.current.forEach(clearTimeout);
    p2pTimersRef.current = [];

    const push = (delay: number, fn: () => void) => {
      p2pTimersRef.current.push(setTimeout(fn, delay));
    };

    push(1800, () =>
      setLiveTranscript(prev => [...prev, {
        speaker: "Insurer (Dr. Smith)",
        text: "Hi, I'm reviewing the prior-auth request for the Lumbar MRI. Can you give me a quick clinical summary?"
      }])
    );
    push(5000, () =>
      setLiveTranscript(prev => [...prev, {
        speaker: "Insurer (Dr. Smith)",
        text: "I'm going to have to uphold the denial here. Our policy requires evidence that the patient tried and failed 6 weeks of conservative physical therapy before we approve advanced imaging."
      }])
    );
    push(7200, () =>
      setAiRebuttal(
        "⚠️ CONSERVATIVE THERAPY TRAP DETECTED\n\n" +
        "Read this exact rebuttal:\n\n" +
        "\"Dr. Smith, per your own clinical guidelines, conservative therapy is explicitly waived in the presence of acute progressive motor deficits. " +
        "My notes from March 12th clearly document 'progressive foot drop and urinary incontinence.' " +
        "These are neurological red flags that satisfy your Contract Exception clause on Page 14, Section B, which mandates immediate approval. " +
        "I am formally requesting an expedited reversal within 24 hours per CA Health & Safety Code § 1371.35.\""
      )
    );
    push(14000, () =>
      setLiveTranscript(prev => [...prev, {
        speaker: "Insurer (Dr. Smith)",
        text: "I… will need to escalate this for secondary review. Please hold."
      }])
    );
    push(17000, () =>
      setLiveTranscript(prev => [...prev, {
        speaker: "System",
        text: "✅ Authorization approved. Reference #AUTH-4821. Imaging cleared."
      }])
    );
  };

  const endP2PCall = () => {
    p2pTimersRef.current.forEach(clearTimeout);
    p2pTimersRef.current = [];
    setIsCallActive(false);
    setLiveTranscript([]);
    setAiRebuttal(null);
  };

  // ── logic code6: Toast helper ────────────────────────────────
  const showToast = (msg: string, duration = 3500) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), duration);
  };

  // ── logic code6: Auto-Dispute handler ───────────────────────
  const handleAutoDispute = (row: UnderpaymentRow) => {
    if (disputedClaims.has(row.claimId) || disputingClaim) return;
    setDisputingClaim(row.claimId);
    setTimeout(() => {
      setDisputedClaims(prev => new Set(Array.from(prev).concat(row.claimId)));
      setDisputingClaim(null);
      showToast(`✅ Bulk dispute filed for ${row.claimId}. Demand letter transmitted to ${row.payer} Appeals Dept. Recovery tracking initiated.`);
    }, 1400);
  };

  // ── logic code6: Mission Control Dispatch handlers ───────────
  const handleEDIDispatch = () => {
    if (ediDispatching || ediSent) return;
    setEdiDispatching(true);
    setTimeout(() => {
      setEdiDispatching(false);
      setEdiSent(true);
      const insurer = verifiedInsurer || "the insurer";
      showToast(`✅ EDI 275 transmitted to ${insurer} clearinghouse. Tracking ID: EDI-${Math.random().toString(36).substring(2, 8).toUpperCase()}`);
    }, 1800);
  };

  const handleFaxDispatch = () => {
    if (faxDispatching || faxSent) return;
    setFaxDispatching(true);
    setTimeout(() => {
      setFaxDispatching(false);
      setFaxSent(true);
      const insurer = verifiedInsurer || "Insurer";
      const faxRef = `FAX-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
      showToast(`✅ Digital fax dispatched to ${insurer} Appeals Dept (+1-800-555-0199). Tracking ID: ${faxRef}`);
    }, 1600);
  };

  const handleMyChartPush = () => {
    if (chartPushing || chartSent) return;
    setChartPushing(true);
    setTimeout(() => {
      setChartPushing(false);
      setChartSent(true);
      showToast(`✅ Patient message pushed to Epic MyChart for ${patientName}. Patient will be notified within 15 minutes.`);
    }, 1200);
  };

  // Reset dispatch state when a new appeal is generated
  const resetDispatch = () => {
    setEdiDispatching(false); setFaxDispatching(false); setChartPushing(false);
    setEdiSent(false); setFaxSent(false); setChartSent(false);
  };

  // ── P2P Negotiation Cheat Sheet ──────────────────────────────
  const generateP2PSheet = async () => {
    if (!finalOutput) return;
    setP2pLoading(true); setP2pSheet(null); setShowP2P(true);
    try {
      const resp = await fetch("/api/negotiate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey, procedure: verifiedProcedure, billingCode: verifiedCode,
          denialReason: verifiedReason, patientName, claimId,
          insurer: verifiedInsurer || "the insurer",
          policyGuidelines: policyGuidelinesCache,
          appealSummary: finalOutput.substring(0, 800),
        }),
      });
      if (!resp.body) return;
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim(); if (!raw) continue;
          try {
            const ev = JSON.parse(raw) as { type: string; cheatSheet?: string; message?: string };
            if (ev.type === "complete" && ev.cheatSheet) setP2pSheet(ev.cheatSheet);
          } catch { /* skip */ }
        }
      }
    } catch (e) { console.error(e); }
    finally { setP2pLoading(false); }
  };

  const copyAppeal = () => {
    if (!finalOutput) return;
    navigator.clipboard.writeText(finalOutput).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  const resetAll = () => {
    setCurrentTab("intake"); setSteps([]); setImage(null); setImageFileName(null);
    setVerifiedProcedure(""); setVerifiedCode(""); setVerifiedReason("");
    setVerifiedDiagnosis(""); setVerifiedInsurer(""); setVerifiedPolicyNumber(""); setVerifiedDenialDate("");
    setConsensusConfidence(null); setHitlQuestion(null); setHitlAnswer("");
    setFinalOutput(null); setAuditScore(null); setProgrammaticScore(null);
    setAuditFeedback(""); setAssertionAttempts(0);
    setLegalFrameworks([]); setClinicalPapers([]); setDarkPatterns([]); setDarkScore(0);
    setPolicyGuidelinesCache(""); setP2pSheet(null); setShowP2P(false);
    setCountry("United States");
    // logic code4 resets
    setAdversarialLog([]); setGapsRounds(0); setLoopholeClosed(false);
    setAutoExtracting(false);
    // logic code5 resets
    endP2PCall();
    setP2pChannel("live");
    // logic code6 resets
    setDisputedClaims(new Set()); setDisputingClaim(null); setToastMessage(null);
    resetDispatch();
  };

  // ─────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────
  const inputCls = "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-all placeholder-slate-600";
  const selectCls = inputCls;

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 flex flex-col font-sans">

      {/* ── GLOBAL TOAST NOTIFICATION (logic code6) ─────────── */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] flex items-start gap-3 px-5 py-3.5 rounded-2xl bg-slate-900/95 border border-emerald-700/60 shadow-2xl shadow-black/60 backdrop-blur-md max-w-lg w-full mx-4 animate-fade-in-down">
          <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-sm text-slate-200 leading-relaxed">{toastMessage}</p>
          <button onClick={() => setToastMessage(null)} className="ml-auto shrink-0 text-slate-500 hover:text-slate-300 text-lg leading-none">&times;</button>
        </div>
      )}

      {/* ── HERO HEADER ─────────────────────────────────────── */}
      <header className="relative border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md sticky top-0 z-50">
        {/* Top gradient strip */}
        <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-blue-600 via-purple-500 to-emerald-500" />
        <div className="px-6 py-3 flex items-center justify-between gap-4">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="relative">
              {/* Q-Shield logo — medical cross inside a shield, layered gradient */}
              <div className="w-10 h-10 rounded-xl shadow-lg shadow-blue-900/60 flex items-center justify-center overflow-hidden"
                style={{ background: "linear-gradient(135deg, #1d4ed8 0%, #4f46e5 50%, #0f766e 100%)" }}>
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none" xmlns="http://www.w3.org/2000/svg">
                  {/* Shield outline */}
                  <path d="M13 2L4 5.5V12.5C4 17.5 8 21.8 13 24C18 21.8 22 17.5 22 12.5V5.5L13 2Z"
                    fill="white" fillOpacity="0.12" stroke="white" strokeOpacity="0.6" strokeWidth="1.2" strokeLinejoin="round" />
                  {/* Medical cross */}
                  <rect x="11" y="7.5" width="4" height="11" rx="1" fill="white" fillOpacity="0.95" />
                  <rect x="7.5" y="11" width="11" height="4" rx="1" fill="white" fillOpacity="0.95" />
                  {/* Pulse dot — top right of cross */}
                  <circle cx="19.5" cy="8" r="2" fill="#34d399" />
                </svg>
              </div>
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full border-2 border-slate-900 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-tight leading-none gradient-text">QLAIMOZA</h1>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800/50">v4.0</span>
              </div>
              <p className="text-[10px] text-slate-500 leading-none mt-0.5">Autonomous Legal, Liquidity &amp; Crowd Intelligence Platform</p>
            </div>
          </div>

          {/* MCP status badges — Gmail/Drive/Docs are wired to workspace actions */}
          <div className="hidden md:flex items-center gap-1.5">
            <button
              disabled={workspaceLoading !== null}
              onClick={() => handleWorkspaceAction("gmail")}
              title="Send appeal via Gmail"
              className={`flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-full border transition-all disabled:opacity-50 bg-blue-950/50 border-blue-700/50 text-blue-300 hover:bg-blue-900/60 hover:border-blue-500/70`}
            >
              {workspaceLoading === "gmail" ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Mail className="w-2.5 h-2.5" />}
              Gmail
              <span className={`w-1.5 h-1.5 rounded-full ${workspaceLoading === "gmail" ? "bg-amber-400 animate-ping" : "bg-blue-400 animate-pulse"}`} />
            </button>
            <button
              disabled={workspaceLoading !== null}
              onClick={() => handleWorkspaceAction("drive")}
              title="Upload appeal to Google Drive"
              className={`flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-full border transition-all disabled:opacity-50 bg-blue-950/50 border-blue-700/50 text-blue-300 hover:bg-blue-900/60 hover:border-blue-500/70`}
            >
              {workspaceLoading === "drive" ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <HardDrive className="w-2.5 h-2.5" />}
              Drive
              <span className={`w-1.5 h-1.5 rounded-full ${workspaceLoading === "drive" ? "bg-amber-400 animate-ping" : "bg-blue-400 animate-pulse"}`} />
            </button>
            <button
              disabled={workspaceLoading !== null}
              onClick={() => handleWorkspaceAction("docs")}
              title="Compile appeal to Google Docs"
              className={`flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-full border transition-all disabled:opacity-50 bg-blue-950/50 border-blue-700/50 text-blue-300 hover:bg-blue-900/60 hover:border-blue-500/70`}
            >
              {workspaceLoading === "docs" ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <FileSearch className="w-2.5 h-2.5" />}
              Docs
              <span className={`w-1.5 h-1.5 rounded-full ${workspaceLoading === "docs" ? "bg-amber-400 animate-ping" : "bg-blue-400 animate-pulse"}`} />
            </button>
            <MCPBadge icon={Database} label="SQLite" active={true} />
            <MCPBadge icon={Globe} label="Fetch" active={true} />
          </div>

          {/* Right: OAuth badge + Sign in + API key + reset */}
          <div className="flex items-center gap-2">

            {/* Dynamic Google OAuth control — Sign in button OR connected badge */}
            {userSession.authenticated ? (
              <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-semibold px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700/50 text-slate-300">
                <svg className="w-3 h-3" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" /><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" /><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" /><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" /></svg>
                OAuth Connected
              </div>
            ) : (
              <button
                onClick={handleGoogleLogin}
                className="hidden sm:flex items-center gap-1.5 text-[10px] font-semibold px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 border border-blue-500/50 text-white transition-all shadow shadow-blue-900/40"
                title="Sign in with Google to enable live Workspace writes"
              >
                <svg className="w-3 h-3" viewBox="0 0 24 24">
                  <path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#fff" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Sign in with Google
              </button>
            )}

            {finalOutput && (
              <button onClick={resetAll} className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700/50 transition-all">
                <RefreshCw className="w-3 h-3" /> New Case
              </button>
            )}
            <input type="password" placeholder="Gemini API Key" aria-label="Gemini API Key"
              className="bg-slate-800/80 border border-slate-700/50 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500 w-52 transition-all text-slate-200 placeholder-slate-500"
              value={apiKey} onChange={e => setApiKey(e.target.value)} />
          </div>
        </div>

        {/* Pipeline progress bar */}
        <div className="border-t border-slate-800/60 px-6 py-2 flex items-center gap-2 text-xs font-semibold">
          {[
            { id: "intake" as PipelineTab, icon: "🕵️", label: "Multi-Model Intake", num: "01" },
            { id: "verification" as PipelineTab, icon: "✅", label: "Human Verification", num: "02" },
            { id: "generation" as PipelineTab, icon: "⚖️", label: "Self-Correcting Generation", num: "03" },
          ].map((step, idx) => (
            <React.Fragment key={step.id}>
              {idx > 0 && <ArrowRight className="w-3 h-3 text-slate-700 shrink-0" />}
              <div className={`flex items-center gap-1.5 transition-all ${currentTab === step.id ? "text-blue-400" :
                  (step.id === "verification" && currentTab === "generation") || step.id === "intake" && currentTab !== "intake"
                    ? "text-emerald-500" : "text-slate-600"
                }`}>
                {(step.id === "verification" && currentTab === "generation") || (step.id === "intake" && currentTab !== "intake")
                  ? <CheckCircle className="w-3 h-3" />
                  : <span className="text-[9px] font-bold opacity-60">{step.num}</span>}
                {step.icon} {step.label}
              </div>
            </React.Fragment>
          ))}
          <div className="ml-auto flex items-center gap-3 text-[10px] text-slate-600">
            <span className="flex items-center gap-1"><Lock className="w-2.5 h-2.5 text-emerald-500" /><span className="text-emerald-600">HIPAA Shield</span></span>
            <span className="flex items-center gap-1"><Zap className="w-2.5 h-2.5 text-purple-500" /><span className="text-purple-600">Native Fn-Calling</span></span>
            <span className="flex items-center gap-1"><Star className="w-2.5 h-2.5 text-amber-500" /><span className="text-amber-600">PubMed Live</span></span>
          </div>
        </div>
      </header>

      {/* ── DASHBOARD TOP-LEVEL TAB BAR (logic code4) ───────────── */}
      <div className="bg-slate-900/80 border-b border-slate-800/60 px-6 py-2 flex items-center gap-2 text-sm font-semibold backdrop-blur-sm sticky top-[105px] z-40">
        <button
          onClick={() => setDashboardTab("pipeline")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${dashboardTab === "pipeline" ? "bg-blue-600 text-white shadow shadow-blue-900/40" : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}
        >
          <Brain className="w-4 h-4" /> Appeal Pipeline
        </button>
        <button
          onClick={() => setDashboardTab("threats")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${dashboardTab === "threats" ? "bg-red-600 text-white shadow shadow-red-900/40" : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}
        >
          <Users className="w-4 h-4" /> Denial Prevention
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-300">
            {liveThreats.length} LIVE
          </span>
        </button>
        <button
          onClick={() => setDashboardTab("factoring")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${dashboardTab === "factoring" ? "bg-emerald-600 text-white shadow shadow-emerald-900/40" : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}
        >
          <DollarSign className="w-4 h-4" /> Cash Flow Accelerator
        </button>
        {/* logic code5: P2P Co-Pilot tab */}
        <button
          onClick={() => setDashboardTab("p2p")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${dashboardTab === "p2p" ? "bg-rose-600 text-white shadow shadow-rose-900/40" : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}
        >
          <PhoneCall className="w-4 h-4" /> Negotiation Workspace
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300">
            JARVIS
          </span>
        </button>
        {/* logic code6: Silent Underpayment Hunter tab */}
        <button
          onClick={() => setDashboardTab("underpayment")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${dashboardTab === "underpayment" ? "bg-amber-600 text-white shadow shadow-amber-900/40" : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}
        >
          <Database className="w-4 h-4" /> Revenue Leakage Intelligence
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300">
            REVENUE LEAK
          </span>
        </button>
        {/* Enterprise Command Center tab */}
        <button
          onClick={() => setDashboardTab("enterprise")}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${dashboardTab === "enterprise" ? "bg-blue-700 text-white shadow shadow-blue-900/40" : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}
        >
          <ShieldCheck className="w-4 h-4" /> Enterprise OS
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-300">
            v5.0
          </span>
        </button>
      </div>

      {/* ── MAIN GRID ─────────────────────────────────────────── */}
      <main className="flex-1 p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-7xl mx-auto w-full">

        {/* ══ LEFT COLUMN ════════════════════════════════════════ */}
        <div className="space-y-4">

          {/* ── THREAT FEED TAB (logic code4 + code5 live) ── */}
          {dashboardTab === "threats" && (
            <ThreatFeedPanel threats={liveThreats} />
          )}

          {/* ── FACTORING DESK TAB (logic code4 + code5 Bloomberg ticker) ── */}
          {dashboardTab === "factoring" && (
            <FactoringDeskPanel
              arbitrageClaims={arbitrageClaims}
              factoringOffers={factoringOffers}
              globalLiquidity={globalLiquidity}
              liquidityFlash={liquidityFlash}
            />
          )}

          {/* ── P2P CO-PILOT TAB (logic code5 + Final update) ── */}
          {dashboardTab === "p2p" && (<section className="rounded-2xl border border-rose-800/30 bg-slate-900/50 backdrop-blur-sm shadow-xl shadow-black/20 flex flex-col overflow-hidden" style={{ minHeight: "620px" }}>

            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/60">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${isCallActive ? "bg-rose-950/60 border-rose-700/50" : "bg-slate-800/60 border-slate-700/40"}`}>
                  <PhoneCall className={`w-4 h-4 ${isCallActive ? "text-rose-400 animate-pulse" : "text-slate-500"}`} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-rose-300">Live P2P Co-Pilot — Omni-Channel Negotiation Workspace</h2>
                  <p className="text-[10px] text-slate-500 mt-0.5">JARVIS-style rebuttal whisperer · Email · Portal · Live Call strategy injection</p>
                </div>
              </div>
              {!isCallActive ? (
                <button
                  onClick={startP2PCall}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all shadow-[0_0_15px_rgba(225,29,72,0.35)]"
                >
                  <Mic className="w-3.5 h-3.5" /> Start Ambient Listening
                </button>
              ) : (
                <button
                  onClick={endP2PCall}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700/50 text-slate-300 transition-all"
                >
                  <VolumeX className="w-3.5 h-3.5" /> End Call
                </button>
              )}
            </div>

            {/* Channel selector strip */}
            <div className="flex items-center gap-1 px-5 py-2.5 border-b border-slate-800/60 bg-slate-950/30">
              {([
                { id: "live", label: "Live Call", icon: PhoneCall },
                { id: "email", label: "Email Drafting", icon: Mail },
                { id: "portal", label: "Portal Appeal", icon: FileText },
              ] as { id: "live" | "email" | "portal"; label: string; icon: React.ElementType }[]).map(ch => (
                <button
                  key={ch.id}
                  onClick={() => setP2pChannel(ch.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${p2pChannel === ch.id
                      ? ch.id === "live" ? "bg-rose-600 text-white shadow-[0_0_12px_rgba(225,29,72,0.35)]"
                        : ch.id === "email" ? "bg-blue-600 text-white"
                          : "bg-emerald-600 text-white"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                    }`}
                >
                  <ch.icon className="w-3 h-3" /> {ch.label}
                </button>
              ))}
              <span className="ml-auto text-[10px] font-mono text-slate-600">Strategy Confidence: <span className="text-emerald-400 font-bold">91%</span></span>
            </div>

            {/* ── LIVE CALL channel ── */}
            {p2pChannel === "live" && (
              <div className="flex-1 grid grid-cols-2 gap-0 divide-x divide-slate-800/60 p-0">
                {/* Left: Live Transcription */}
                <div className="flex flex-col p-4 space-y-3">
                  <h3 className="text-[10px] font-bold text-slate-500 tracking-widest uppercase flex items-center gap-2">
                    {isCallActive && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />}
                    Live Audio Transcript
                  </h3>
                  <div className="flex-1 overflow-y-auto space-y-3 font-mono text-xs min-h-[260px] max-h-[380px]">
                    {!isCallActive && liveTranscript.length === 0 && (
                      <p className="text-slate-600 italic">Waiting for call to connect…</p>
                    )}
                    {liveTranscript.map((line, i) => (
                      <div key={i} className="animate-fade-in-down space-y-0.5">
                        <span className={`font-bold ${line.speaker.startsWith("System") ? "text-emerald-400"
                            : line.speaker.startsWith("Insurer") ? "text-rose-400"
                              : "text-blue-400"
                          }`}>{line.speaker}:</span>
                        <p className="text-slate-300 ml-1 leading-relaxed">{line.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
                {/* Right: Tactical AI Rebuttal */}
                <div className="flex flex-col p-4 space-y-3">
                  <h3 className="text-[10px] font-bold text-slate-500 tracking-widest uppercase flex items-center gap-2">
                    <Shield className="w-3 h-3 text-blue-400" /> Tactical AI Rebuttal
                  </h3>
                  <div className="flex-1 min-h-[260px]">
                    {aiRebuttal ? (
                      <div className="animate-fade-in-down rounded-xl bg-blue-950/20 border border-blue-500/40 p-4 space-y-3 shadow-[0_0_20px_rgba(59,130,246,0.12)]">
                        <div className="flex items-center gap-2 text-amber-400 font-bold text-xs border-b border-amber-500/30 pb-2">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          PAYER TRAP DETECTED
                        </div>
                        <p className="text-slate-200 text-xs leading-relaxed whitespace-pre-wrap font-medium">
                          {aiRebuttal.split("Read this exact rebuttal:\n\n")[1] ?? aiRebuttal}
                        </p>
                        <div className="flex items-center justify-between pt-2 border-t border-blue-500/20 text-[10px]">
                          <span className="text-blue-400 font-mono">Source: Provider Contract Pg. 14, Sec B</span>
                          <span className="bg-blue-600 text-white px-2 py-1 rounded font-bold animate-pulse">READ ALOUD</span>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-slate-600 space-y-3 min-h-[200px]">
                        <Activity className={`w-8 h-8 ${isCallActive ? "animate-pulse text-blue-500" : ""}`} />
                        <p className="text-xs text-center px-4 font-mono leading-relaxed">
                          {isCallActive
                            ? "Analysing payer logic…\nStanding by for rebuttal injection."
                            : "Qlaimoza Co-Pilot Offline.\nStart a call to activate JARVIS mode."}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── EMAIL DRAFTING channel ── */}
            {p2pChannel === "email" && (
              <div className="flex-1 p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  {/* Strategy sidebar */}
                  <div className="rounded-xl bg-blue-950/20 border border-blue-800/30 p-4 space-y-3">
                    <h3 className="text-[10px] font-bold text-blue-400 uppercase tracking-widest">Suggested Strategy</h3>
                    <div className="space-y-2 text-xs">
                      {[
                        { icon: CheckCircle, text: "Use Policy Clause 4.2 — Acute Neurological Exemption", color: "text-emerald-400" },
                        { icon: CheckCircle, text: "Reference prior approval for identical procedure (CLM-IN-7721)", color: "text-emerald-400" },
                        { icon: CheckCircle, text: "Attach MRI findings — nerve root compression at L4-L5", color: "text-emerald-400" },
                        { icon: AlertCircle, text: "Conservative therapy waiver required (foot drop documented)", color: "text-amber-400" },
                      ].map((item, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <item.icon className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${item.color}`} />
                          <span className="text-slate-300 leading-relaxed">{item.text}</span>
                        </div>
                      ))}
                    </div>
                    <div className="border-t border-blue-800/30 pt-3 flex items-center justify-between text-[10px]">
                      <span className="text-slate-500">Strategy Confidence</span>
                      <span className="text-emerald-400 font-bold">91%</span>
                    </div>
                  </div>
                  {/* Draft preview */}
                  <div className="rounded-xl bg-slate-950/60 border border-slate-800/60 p-4 flex flex-col space-y-2">
                    <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Email Draft Preview</h3>
                    <div className="flex-1 font-mono text-[11px] text-slate-300 leading-relaxed space-y-1.5 overflow-y-auto max-h-[260px]">
                      <p><strong className="text-slate-400">To:</strong> appeals@{(verifiedInsurer || "insurer").toLowerCase().replace(/\s+/g, "")}.com</p>
                      <p><strong className="text-slate-400">Subject:</strong> Formal Appeal — {verifiedCode || "CPT Code"} — Claim {claimId}</p>
                      <p className="border-t border-slate-800 pt-2 mt-2">Dear Medical Director,</p>
                      <p>We are formally appealing the denial of Claim <strong>{claimId}</strong> for patient <strong>{patientName}</strong> regarding <strong>{verifiedProcedure || "the denied procedure"}</strong> ({verifiedCode}).</p>
                      <p>Per your contract Policy Clause 4.2, conservative therapy requirements are waived in the presence of acute neurological deficits. Our attending physician has documented <em>progressive foot drop and motor deficit</em>, satisfying this exemption criteria.</p>
                      <p>We respectfully request an expedited reversal within 24 hours per applicable insurance regulations.</p>
                      <p className="mt-2">Sincerely,<br />Appeals Department</p>
                    </div>
                    <button
                      onClick={() => handleWorkspaceAction("gmail")}
                      className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white transition-all border border-blue-500/50"
                    >
                      <Mail className="w-3.5 h-3.5" /> Send via Gmail
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── PORTAL APPEAL channel ── */}
            {p2pChannel === "portal" && (
              <div className="flex-1 p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  {/* Rebuttal points */}
                  <div className="rounded-xl bg-emerald-950/20 border border-emerald-800/30 p-4 space-y-3">
                    <h3 className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">Portal Submission Checklist</h3>
                    <div className="space-y-2.5">
                      {[
                        { done: true, text: "Denial letter received & catalogued" },
                        { done: true, text: "Clinical notes with motor deficit language" },
                        { done: !!verifiedCode, text: `CPT/ROHINI code validated (${verifiedCode || "pending"})` },
                        { done: !!verifiedDiagnosis, text: `ICD-10 code confirmed (${verifiedDiagnosis || "pending"})` },
                        { done: !!finalOutput, text: "AI appeal letter generated & audited" },
                        { done: false, text: "Submit via payer portal with supporting attachments" },
                      ].map((item, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs">
                          <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${item.done ? "bg-emerald-500 border-emerald-500" : "border-slate-600"}`}>
                            {item.done && <CheckCircle className="w-2.5 h-2.5 text-white" />}
                          </div>
                          <span className={item.done ? "text-slate-300" : "text-slate-500"}>{item.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Appeal summary for portal paste */}
                  <div className="rounded-xl bg-slate-950/60 border border-slate-800/60 p-4 flex flex-col space-y-2">
                    <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Portal Paste — Appeal Summary</h3>
                    <div className="flex-1 font-mono text-[11px] text-slate-300 leading-relaxed overflow-y-auto max-h-[220px] bg-slate-900/60 rounded-lg p-3 border border-slate-800">
                      {finalOutput
                        ? finalOutput.substring(0, 600) + "\n\n[…see full letter attached as PDF]"
                        : "Generate an appeal first via the Appeal Pipeline tab to populate this field."}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={copyAppeal}
                        disabled={!finalOutput}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 transition-all border border-slate-700/50"
                      >
                        {copied ? <><Check className="w-3 h-3" />Copied!</> : <><Copy className="w-3 h-3" />Copy for Portal</>}
                      </button>
                      <button
                        onClick={() => finalOutput && downloadAsPDF(finalOutput, claimId)}
                        disabled={!finalOutput}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition-all"
                      >
                        <Download className="w-3 h-3" /> Download PDF
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Info footer */}
            <div className="px-5 py-3 border-t border-slate-800/60 bg-slate-950/30 flex items-center justify-between">
              <p className="text-[10px] text-slate-600 leading-relaxed">
                <strong className="text-slate-500">Demo mode:</strong> Live Call simulates real-time ambient transcription. Email/Portal use extracted claim data to pre-populate drafts.
              </p>
              {p2pChannel === "live" && (
                <div className="flex gap-2 shrink-0 ml-4">
                  <button onClick={() => handleWorkspaceAction("docs")} className="flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700/50 text-blue-300 transition-all">
                    <FileText className="w-3 h-3" /> Export to Docs
                  </button>
                  <button onClick={() => handleWorkspaceAction("drive")} className="flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700/50 text-emerald-300 transition-all">
                    <HardDrive className="w-3 h-3" /> Save to Drive
                  </button>
                </div>
              )}
            </div>
          </section>
          )}

          {/* ── SILENT UNDERPAYMENT HUNTER TAB (logic code6) ── */}
          {dashboardTab === "underpayment" && (
            <section className="rounded-2xl border border-amber-800/30 bg-slate-900/50 backdrop-blur-sm p-5 space-y-4 shadow-xl shadow-black/20">
              {/* Header */}
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-950/60 border border-amber-800/40 flex items-center justify-center shrink-0">
                    <Database className="w-4 h-4 text-amber-400" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-amber-300">Contract Variance &amp; Revenue Leakage Intelligence</h2>
                    <p className="text-[10px] text-slate-500 mt-0.5">India (TPA remittance · ROHINI rates) &amp; Global (835 EDI) — cross-referenced against master payer contracts</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wide">Total Recoverable</p>
                  <p className="text-xl font-mono font-bold text-amber-400">{formatCurrency(totalUnderpaymentVariance)}</p>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Qlaimoza continuously ingests TPA remittance statements (India) and 835 EDI files (US/Global), comparing actual payer deposits line-by-line against your negotiated master contracts. Silent underpayments are flagged and bulk-dispute letters dispatched autonomously.
              </p>

              {/* Ledger table */}
              <div className="overflow-x-auto rounded-xl border border-slate-800/60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-500 bg-slate-950/60">
                      <th className="py-2.5 px-3">Claim ID</th>
                      <th className="py-2.5 px-3">Payer</th>
                      <th className="py-2.5 px-3">Procedure</th>
                      <th className="py-2.5 px-3 text-emerald-500">Contracted</th>
                      <th className="py-2.5 px-3 text-rose-500">Paid</th>
                      <th className="py-2.5 px-3 text-amber-400">Variance</th>
                      <th className="py-2.5 px-3">AI Reason</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {underpaymentLedger.map((row) => {
                      const disputed = disputedClaims.has(row.claimId);
                      const disputing = disputingClaim === row.claimId;
                      return (
                        <tr key={row.claimId} className={`border-b border-slate-800/50 transition-colors ${disputed ? "bg-emerald-950/10" : "hover:bg-slate-800/20"}`}>
                          <td className="py-2.5 px-3 font-bold text-slate-300 font-mono">{row.claimId}</td>
                          <td className="py-2.5 px-3 text-slate-300">{row.payer}</td>
                          <td className="py-2.5 px-3 text-slate-400">{row.procedure}</td>
                          <td className="py-2.5 px-3 font-mono text-emerald-400">{formatCurrency(row.contractedRate)}</td>
                          <td className="py-2.5 px-3 font-mono text-rose-400">{formatCurrency(row.actualPaid)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-amber-400 bg-amber-950/10 border-x border-amber-900/20">
                            {formatCurrency(Math.abs(row.variance))}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 text-[10px] max-w-[140px]">{row.reason}</td>
                          <td className="py-2.5 px-3 text-right">
                            {disputed ? (
                              <span className="flex items-center justify-end gap-1 text-[10px] font-bold text-emerald-400">
                                <CheckCircle className="w-3 h-3" /> Filed
                              </span>
                            ) : (
                              <button
                                onClick={() => handleAutoDispute(row)}
                                disabled={!!disputingClaim}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white transition-all shadow-[0_0_8px_rgba(217,119,6,0.3)] ml-auto"
                              >
                                {disputing
                                  ? <><Loader2 className="w-3 h-3 animate-spin" />Filing…</>
                                  : "Auto-Dispute"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Summary footer */}
              <div className="rounded-xl bg-slate-950/50 border border-amber-900/20 p-3 flex items-center gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  <strong className="text-amber-400">Industry benchmark:</strong> Hospitals lose 3–5% of total revenue to silent underpayments. Click <em>Auto-Dispute</em> to autonomously generate and transmit a formal demand letter to the payer's appeals department.
                </p>
              </div>
            </section>
          )}

          {/* ══ ENTERPRISE COMMAND CENTER (v5.0) ══════════════════ */}
          {dashboardTab === "enterprise" && (
            <div className="col-span-full grid grid-cols-1 lg:grid-cols-12 gap-5">

              {/* ── KPI bar ── */}
              <div className="col-span-full bg-white/5 border border-slate-800/60 rounded-2xl px-6 py-4 grid grid-cols-2 md:grid-cols-4 gap-6">
                <div>
                  <p className="text-[9px] text-slate-500 font-mono uppercase tracking-wide">[Demo] MTD Revenue Preserved</p>
                  <h2 className="text-lg font-bold text-emerald-400 mt-1">{jurisdiction === "India" ? "₹18,70,400" : "$224,440"}</h2>
                </div>
                <div className="border-l border-slate-800 pl-4">
                  <p className="text-[9px] text-slate-500 font-mono uppercase tracking-wide">[Sample] Expected Recovery</p>
                  <h2 className="text-lg font-bold text-slate-200 mt-1">{jurisdiction === "India" ? "₹4.2 Crore" : "$504,000"}</h2>
                </div>
                <div className="border-l border-slate-800 pl-4">
                  <p className="text-[9px] text-slate-500 font-mono uppercase tracking-wide">[Demo] Denial Prevention</p>
                  <h2 className="text-lg font-bold text-blue-400 mt-1">94.2%</h2>
                </div>
                <div className="border-l border-slate-800 pl-4">
                  <p className="text-[9px] text-slate-500 font-mono uppercase tracking-wide">[Sample] Overturn Success</p>
                  <h2 className="text-lg font-bold text-slate-200 mt-1">83.1%</h2>
                </div>
              </div>

              {/* ── sub-tab bar ── */}
              <div className="col-span-full flex gap-1 border-b border-slate-800/60 pb-0 items-center">
                {([
                  { id: "recover", label: "1. Recover (Revenue Queue)" },
                  { id: "prevent", label: "2. Prevent (Note Auditor)" },
                  { id: "lab", label: "3. Validation (AI Eval Lab)" },
                ] as { id: "recover" | "prevent" | "lab"; label: string }[]).map(t => (
                  <button key={t.id} onClick={() => setEntActiveTab(t.id)}
                    className={`px-4 py-2 text-xs font-bold border-b-2 transition-all ${entActiveTab === t.id ? "border-blue-500 text-blue-400" : "border-transparent text-slate-500 hover:text-slate-300"}`}>
                    {t.label}
                  </button>
                ))}
                {/* Jurisdiction switcher + Overwatch toggle */}
                <div className="ml-auto flex items-center gap-3 pb-1">
                  {/* Toggle: expands/collapses the Live Agent State Graph on the right */}
                  <button
                    onClick={() => setIsEntOverwatchOpen(v => !v)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition-all ${isEntOverwatchOpen
                        ? "bg-slate-900 text-blue-400 border-blue-700/60 shadow-[0_0_10px_rgba(59,130,246,0.2)]"
                        : "bg-slate-800/60 text-slate-400 border-slate-700/40 hover:text-slate-200 hover:bg-slate-700/60"
                      }`}
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    {isEntOverwatchOpen ? "Close Agent Graph" : "View Agent Graph & Logs"}
                    {isEntOverwatchOpen
                      ? <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                      : <ChevronLeft className="w-3.5 h-3.5 ml-0.5" />}
                  </button>
                  <span className="text-[10px] text-slate-500 font-bold">Profile:</span>
                  <select
                    value={jurisdiction}
                    onChange={e => {
                      const jx = e.target.value as "US" | "India";
                      setJurisdiction(jx);
                      setEnterpriseClaims(ENTERPRISE_CLAIMS[jx]);
                      setSelectedEntClaim(ENTERPRISE_CLAIMS[jx][0] ?? null);
                      setEntGovernance(ACTIVE_GOVERNANCE[jx]);
                      setEntFinalAppeal(null); setEntPipelineLogs([]);
                      setEntCalibration(null); setEntFhirBundle(null); setEntApproved(false);
                      setIsEntOverwatchOpen(false);
                    }}
                    className="bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 rounded px-2 py-1 outline-none cursor-pointer">
                    <option value="India">India (TPA / ROHINI / ABDM)</option>
                    <option value="US">United States (CPT / ERISA)</option>
                  </select>
                </div>
              </div>

              {/* ── LEFT COLUMN — wider when graph is collapsed ── */}
              <div className={`space-y-4 transition-all ${isEntOverwatchOpen ? "col-span-full lg:col-span-7" : "col-span-full lg:col-span-12"}`}>

                {/* RECOVER: revenue queue */}
                {entActiveTab === "recover" && (
                  <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl overflow-hidden shadow-xl">
                    <div className="p-4 bg-slate-950/40 border-b border-slate-800/60 flex justify-between items-center">
                      <h3 className="font-bold text-xs text-slate-300 flex items-center gap-1.5">
                        <TrendingUp className="w-4 h-4 text-blue-400" /> Revenue Priority Queue
                      </h3>
                      <span className="text-[8px] bg-slate-800 text-slate-400 font-bold px-2 py-0.5 rounded">Risk Prioritized</span>
                    </div>
                    <div className="divide-y divide-slate-800/50">
                      {enterpriseClaims.map(claim => (
                        <div key={claim.id}
                          onClick={() => { setSelectedEntClaim(claim); setEntFinalAppeal(null); setEntPipelineLogs([]); setEntCalibration(null); setEntFhirBundle(null); setEntApproved(false); }}
                          className={`p-4 hover:bg-slate-800/30 cursor-pointer transition-all flex justify-between items-start gap-3 ${selectedEntClaim?.id === claim.id ? "bg-slate-800/40 border-l-4 border-blue-500" : ""}`}>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-xs text-slate-200">{claim.id}</span>
                              <span className="text-[8px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded font-semibold shrink-0">{claim.currentStage}</span>
                            </div>
                            <p className="text-[10px] text-slate-500 mt-1">{claim.patientName} • {claim.payer}</p>
                            <p className="text-[10px] text-slate-600 mt-0.5 line-clamp-2">{claim.denialReason}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-bold text-sm text-slate-200">
                              {jurisdiction === "India" ? `₹${claim.value.toLocaleString("en-IN")}` : `$${claim.value.toLocaleString("en-US")}`}
                            </p>
                            <p className="text-[9px] font-mono text-slate-500 mt-0.5">{claim.cptCode}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* PREVENT: real-time note auditor */}
                {entActiveTab === "prevent" && (
                  <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-5 space-y-4 shadow-xl">
                    <h3 className="font-bold text-xs text-slate-200 flex items-center gap-1.5">
                      <Cpu className="w-4 h-4 text-blue-400" /> Upstream Clinical Note Auditor
                    </h3>
                    <p className="text-[10px] text-slate-500">Calculates pre-submission denial risk before the claim reaches billing.</p>
                    <textarea rows={7}
                      className="w-full bg-slate-950/60 border border-slate-700/60 rounded-xl p-3 text-xs text-slate-200 focus:outline-none focus:border-blue-500 resize-none placeholder-slate-600"
                      placeholder="Paste physician chart notes here..."
                      value={entPreventNotes} onChange={e => setEntPreventNotes(e.target.value)} />
                    {entPreventNotes.length > 8 && (() => {
                      const note = entPreventNotes.toLowerCase();
                      const hasExemption = note.includes("foot drop") || note.includes("motor") || note.includes("neurological") || note.includes("weakness");
                      const hasTherapy = note.includes("physical therapy") || note.includes("conservative");
                      const risk = hasExemption ? 5 : hasTherapy ? 35 : 82;
                      return (
                        <div className="space-y-3">
                          <div className="flex justify-between items-center">
                            <span className="text-xs text-slate-400">Predicted Denial Risk:</span>
                            <span className={`text-sm font-bold ${risk > 50 ? "text-rose-400" : risk > 25 ? "text-amber-400" : "text-emerald-400"}`}>{risk}%</span>
                          </div>
                          <div className="space-y-1 text-xs">
                            {hasExemption && <div className="text-emerald-400 flex items-center gap-1.5"><CheckCircle className="w-3 h-3" /> Acute exemption criteria detected</div>}
                            {hasTherapy && <div className="text-emerald-400 flex items-center gap-1.5"><CheckCircle className="w-3 h-3" /> Conservative therapy documented</div>}
                            {!hasExemption && <div className="text-rose-400 flex items-center gap-1.5"><AlertCircle className="w-3 h-3" /> Missing neurological exemption language</div>}
                            {!hasTherapy && <div className="text-rose-400 flex items-center gap-1.5"><AlertCircle className="w-3 h-3" /> Missing conservative therapy documentation</div>}
                          </div>
                          {risk > 40 && <div className="bg-amber-950/30 border border-amber-800/40 rounded-xl p-3 text-[11px] text-amber-300">💡 <strong>Suggested Fix:</strong> Add progressive motor deficit language (foot drop) before submitting billing.</div>}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* AI EVALUATION LAB */}
                {entActiveTab === "lab" && (
                  <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-5 space-y-5 shadow-xl">
                    <div>
                      <h3 className="font-bold text-xs text-slate-200 flex items-center gap-1.5"><Activity className="w-4 h-4 text-blue-400" /> AI Evaluation Lab</h3>
                      <p className="text-[10px] text-slate-500 mt-1">Live statistical tracing ensuring mathematical precision and regulatory alignment.</p>
                    </div>

                    {/* Metric grid — single column cards, each card has two-column label/value rows */}
                    <div className="space-y-3 text-xs font-mono">
                      {/* Row 1: Model Performance + OCR side-by-side at md+ */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="bg-slate-950/60 border border-slate-800/60 p-3 rounded-xl space-y-2">
                          <h4 className="text-[10px] font-bold text-slate-400 uppercase border-b border-slate-800 pb-1.5 mb-2">Model Performance</h4>
                          {[
                            ["Appeals Generated", evaluationLabMetrics.appealsGenerated.toLocaleString(), "text-slate-200"],
                            ["Human Acceptance", `${evaluationLabMetrics.humanAcceptanceRate}%`, "text-emerald-400"],
                            ["Submitted", evaluationLabMetrics.appealsSubmitted.toLocaleString(), "text-slate-200"],
                            ["Overturned", `${evaluationLabMetrics.appealsOverturned}%`, "text-emerald-400"],
                          ].map(([lbl, val, cls]) => (
                            <div key={lbl} className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 text-[11px] leading-tight">{lbl}</span>
                              <span className={`font-bold tabular-nums text-[11px] shrink-0 ${cls}`}>{val}</span>
                            </div>
                          ))}
                        </div>
                        <div className="bg-slate-950/60 border border-slate-800/60 p-3 rounded-xl space-y-2">
                          <h4 className="text-[10px] font-bold text-slate-400 uppercase border-b border-slate-800 pb-1.5 mb-2">OCR & Processing</h4>
                          {[
                            ["Claims Parsed", evaluationLabMetrics.ocrClaimsProcessed.toLocaleString(), "text-slate-200"],
                            ["OCR Accuracy", `${evaluationLabMetrics.ocrAccuracy}%`, "text-emerald-400"],
                            ["Doc Classification", `${evaluationLabMetrics.documentClassificationAccuracy}%`, "text-slate-200"],
                          ].map(([lbl, val, cls]) => (
                            <div key={lbl} className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 text-[11px] leading-tight">{lbl}</span>
                              <span className={`font-bold tabular-nums text-[11px] shrink-0 ${cls}`}>{val}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      {/* Row 2: Retrieval Quality + Inference Telemetry */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="bg-slate-950/60 border border-slate-800/60 p-3 rounded-xl space-y-2">
                          <h4 className="text-[10px] font-bold text-slate-400 uppercase border-b border-slate-800 pb-1.5 mb-2">Retrieval Quality</h4>
                          {[
                            ["Graph Match", `${evaluationLabMetrics.graphMatchAccuracy}%`, "text-slate-200"],
                            ["PubMed Precision", `${evaluationLabMetrics.pubmedPrecision}%`, "text-emerald-400"],
                            ["Policy Match", `${evaluationLabMetrics.contractMatchRate}%`, "text-slate-200"],
                          ].map(([lbl, val, cls]) => (
                            <div key={lbl} className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 text-[11px] leading-tight">{lbl}</span>
                              <span className={`font-bold tabular-nums text-[11px] shrink-0 ${cls}`}>{val}</span>
                            </div>
                          ))}
                        </div>
                        <div className="bg-slate-950/60 border border-slate-800/60 p-3 rounded-xl space-y-2">
                          <h4 className="text-[10px] font-bold text-slate-400 uppercase border-b border-slate-800 pb-1.5 mb-2">Inference Telemetry</h4>
                          {[
                            ["Hallucination Rate", `${evaluationLabMetrics.hallucinationRate}%`, "text-emerald-400"],
                            ["Avg Latency", `${evaluationLabMetrics.avgPipelineLatency}s`, "text-slate-200"],
                            ["P95 Latency", `${evaluationLabMetrics.p95Latency}s`, "text-slate-200"],
                            ["Safety Violations", "0", "text-emerald-400"],
                          ].map(([lbl, val, cls]) => (
                            <div key={lbl} className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 text-[11px] leading-tight">{lbl}</span>
                              <span className={`font-bold tabular-nums text-[11px] shrink-0 ${cls}`}>{val}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* EHR integration status */}
                    <div className="border-t border-slate-800/60 pt-3 space-y-2">
                      <h4 className="text-[10px] font-bold text-slate-500 uppercase">EHR Integration Ports</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {activeIntegrations.map((ep, i) => (
                          <div key={i} className="bg-slate-950/60 border border-slate-800/60 p-2 rounded-lg flex justify-between items-center text-[10px]">
                            <span className="font-bold text-slate-400">{ep.system}</span>
                            <span className="text-emerald-400 font-bold flex items-center gap-1"><span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />{ep.latency}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

              </div>{/* end left column */}

              {/* ── RIGHT COLUMN: Live Agent Graph + calibration + FHIR + final appeal — only shown when expanded ── */}
              <div className={`space-y-4 transition-all ${isEntOverwatchOpen ? "col-span-full lg:col-span-5" : "col-span-full lg:col-span-12"}`}>
                {selectedEntClaim ? (
                  <>
                    {/* Trigger console */}
                    <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-5 shadow-xl flex justify-between items-center">
                      <div className="text-xs">
                        <span className="text-slate-500">Selected claim:</span>
                        <h4 className="font-bold text-slate-200 text-sm mt-0.5">{selectedEntClaim.id} — {selectedEntClaim.patientName}</h4>
                        <p className="text-[10px] text-slate-600 mt-0.5">{selectedEntClaim.denialReason}</p>
                      </div>
                      <button onClick={() => runEnterprisePipeline(selectedEntClaim)} disabled={entProcessing}
                        className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-lg shadow-blue-900/30">
                        {entProcessing ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Processing…</> : <><Play className="w-3.5 h-3.5 fill-current" />Launch Decision Pipeline</>}
                      </button>
                    </div>

                    {/* Pipeline execution trace + Governance — shown in Live Agent State Graph panel on the right when expanded */}

                    {/* Confidence calibration + governance side-by-side */}
                    {entCalibration && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-5 space-y-3 shadow-xl">
                          <h4 className="font-bold text-xs text-slate-200 flex items-center gap-1.5"><Activity className="w-4 h-4 text-blue-400" /> Confidence Calibration Matrix</h4>
                          <div className="flex justify-between items-center border-b border-slate-800/60 pb-2">
                            <span className="text-xs text-slate-400">Calculated Probability:</span>
                            <span className={`text-sm font-bold ${entCalibration.score >= 70 ? "text-emerald-400" : entCalibration.score >= 50 ? "text-amber-400" : "text-rose-400"}`}>{entCalibration.score}%</span>
                          </div>
                          <div className="space-y-2">
                            <span className="text-[10px] text-slate-500 font-bold block">Contributing Factors:</span>
                            {entCalibration.factors.map((f, i) => (
                              <div key={i} className="flex justify-between items-center text-xs">
                                <span className="text-slate-400 flex items-center gap-1">{f.positive ? "✓" : "✗"} {f.factor}</span>
                                <span className={`font-bold ${f.positive ? "text-emerald-400" : "text-rose-400"}`}>{f.positive ? "+" : ""}{f.impact}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        {entGovernance && (
                          <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-5 space-y-3 shadow-xl">
                            <h4 className="font-bold text-xs text-slate-200 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-blue-400" /> Governance Metadata</h4>
                            <div className="space-y-2 text-[10px] font-mono text-slate-500">
                              {([["AI Model", entGovernance.modelVersion], ["Policy Rules", entGovernance.policyVersion], ["Prompt Template", entGovernance.promptVersion], ["Appeal Template", entGovernance.appealTemplateVersion]] as [string, string][]).map(([k, v]) => (
                                <div key={k} className="flex justify-between border-b border-slate-800/40 pb-1.5">
                                  <span className="text-slate-600">{k}:</span>
                                  <span className="text-slate-300 font-semibold">{v}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* FHIR R4 interoperability feed */}
                    {entFhirBundle && (
                      <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-5 space-y-3 shadow-xl">
                        <h4 className="font-bold text-xs text-slate-200 flex items-center gap-1.5"><Database className="w-4 h-4 text-blue-400" /> FHIR R4 Interoperability Feed</h4>
                        <p className="text-[10px] text-slate-500">ABDM-compliant FHIR bundle transmitted to hospital EMR via secure endpoint.</p>
                        <pre className="bg-slate-950 text-emerald-400 p-3 rounded-xl font-mono text-[9px] overflow-x-auto max-h-36 border border-slate-800 leading-normal">
                          {JSON.stringify(entFhirBundle, null, 2)}
                        </pre>
                      </div>
                    )}

                    {/* Final appeal + human approval gate */}
                    {entFinalAppeal && (
                      <div className="bg-slate-900/60 border border-emerald-800/30 rounded-2xl p-5 space-y-4 shadow-xl border-t-4 border-t-emerald-500">

                        {/* Header row — title + Docs/Drive contextual MCP buttons */}
                        <div className="flex items-start justify-between gap-3 border-b border-slate-800/60 pb-3">
                          <div>
                            <h4 className="font-bold text-xs text-slate-200">Compliance-Audited Transmittal Appeal</h4>
                            <p className="text-[10px] text-slate-500 mt-0.5">Pipeline compilation complete. Export or edit prior to human sign-off.</p>
                          </div>
                          {/* Contextual Google Workspace MCP buttons — collaborative drafting & compliance archiving */}
                          <div className="flex gap-2 shrink-0">
                            <button
                              onClick={() => handleWorkspaceAction("docs")}
                              disabled={workspaceLoading !== null}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 text-blue-300 hover:text-blue-200 disabled:opacity-50 transition-all"
                              title="Create collaborative Google Doc for clinical team editing"
                            >
                              {workspaceLoading === "docs" ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileText className="w-3 h-3" />}
                              Export to Docs
                            </button>
                            <button
                              onClick={() => handleWorkspaceAction("drive")}
                              disabled={workspaceLoading !== null}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 text-emerald-300 hover:text-emerald-200 disabled:opacity-50 transition-all"
                              title="Archive immutable copy + FHIR payload to Google Drive compliance folder"
                            >
                              {workspaceLoading === "drive" ? <Loader2 className="w-3 h-3 animate-spin" /> : <HardDrive className="w-3 h-3" />}
                              Save to Drive
                            </button>
                          </div>
                        </div>

                        <div className="bg-slate-950/60 border border-slate-800/60 rounded-xl p-4 font-mono text-xs whitespace-pre-wrap text-slate-300 max-h-64 overflow-y-auto leading-relaxed">
                          {entFinalAppeal}
                        </div>

                        {/* Download PDF */}
                        <button onClick={() => downloadAsPDF(entFinalAppeal, selectedEntClaim.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700/50 transition-all">
                          <Download className="w-3 h-3" /> Download Appeal PDF
                        </button>

                        {/* Human approval gate + Gmail dispatch (unlocked after approval) */}
                        <div className="border-t border-slate-800/60 pt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                          <div className="text-xs">
                            <span className="text-slate-400 font-bold block mb-0.5">Human-In-The-Loop Security Gate</span>
                            <p className="text-slate-600">Appeals must receive explicit human sign-off before submission queue.</p>
                          </div>
                          <div className="flex gap-2 shrink-0">
                            {/* Approve button */}
                            <button
                              onClick={() => { setEntApproved(true); showToast(`✅ Claim ${selectedEntClaim.id} approved and released to Submission Queue.`); }}
                              disabled={entApproved}
                              className={`text-xs font-bold px-5 py-2.5 rounded-xl flex items-center gap-2 transition-all ${entApproved ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/50 cursor-not-allowed" : "bg-slate-900 hover:bg-slate-800 text-white border border-slate-700 shadow-md"}`}>
                              {entApproved ? <><CheckCircle className="w-4 h-4" /> Approved & Released</> : <><Lock className="w-4 h-4" /> Approve &amp; Submit Claim</>}
                            </button>
                            {/* Gmail dispatch — only active after human approval */}
                            <button
                              onClick={() => handleWorkspaceAction("gmail")}
                              disabled={!entApproved || workspaceLoading !== null}
                              className={`text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 transition-all border shadow-md ${entApproved
                                  ? "bg-blue-600 hover:bg-blue-500 text-white border-blue-500/50 shadow-blue-900/30"
                                  : "bg-slate-800/60 text-slate-500 border-slate-700/40 cursor-not-allowed opacity-50"
                                }`}
                              title={entApproved ? "Dispatch approved appeal via Gmail to payer appeals inbox" : "Approve the claim first to enable Gmail dispatch"}
                            >
                              {workspaceLoading === "gmail" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                              Send via Gmail
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-12 flex flex-col items-center justify-center text-center min-h-[300px] shadow-xl">
                    <Database className="w-10 h-10 text-slate-700 mb-3" />
                    <h4 className="font-bold text-sm text-slate-300">Select a claim to initialize the Decision Pipeline</h4>
                    <p className="text-xs text-slate-600 mt-1 max-w-sm">Loads rules, retrieves institutional memory, and drafts a compliant, explainable appeal.</p>
                  </div>
                )}
              </div>{/* end right column */}

            </div>
          )}{/* end enterprise tab */}

          {/* ── PIPELINE TAB ── only renders when dashboardTab === "pipeline" ── */}
          {dashboardTab === "pipeline" && (<>

            {/* TAB 1 — INTAKE */}
            {currentTab === "intake" && (
              <section className="rounded-2xl border border-slate-800/60 bg-slate-900/50 backdrop-blur-sm p-5 space-y-4 shadow-xl shadow-black/20">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-950/60 border border-blue-800/40 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-blue-400" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-200">Ingest Denial Letter</h2>
                    <p className="text-[10px] text-slate-500 mt-0.5">3-model ensemble extraction at temps 0.0 / 0.1 / 0.15</p>
                  </div>
                </div>

                <div role="button" tabIndex={0} aria-label="Upload denial letter"
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={e => e.key === "Enter" && fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700/60 hover:border-blue-500/50 cursor-pointer rounded-xl p-6 flex flex-col items-center justify-center bg-slate-950/40 transition-all min-h-[130px] group">
                  <input type="file" ref={fileInputRef} onChange={handleImageUpload} accept="image/*,application/pdf" className="hidden" aria-hidden="true" />
                  {image ? (
                    <div className="text-center">
                      {image.startsWith("data:application/pdf") ? (
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-14 h-14 rounded-xl bg-slate-800/60 border border-slate-700/40 flex items-center justify-center">
                            <FileText className="w-7 h-7 text-red-400" />
                          </div>
                          <p className="text-xs text-slate-300 font-medium">{imageFileName}</p>
                          <p className="text-[10px] text-slate-500">PDF · Gemini Vision will process all pages</p>
                        </div>
                      ) : (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={image} alt="Denial letter" className="max-h-28 rounded-lg object-contain mx-auto mb-2 ring-1 ring-slate-700" />
                          <p className="text-xs text-slate-400">{imageFileName}</p>
                        </>
                      )}
                      <p className="text-[10px] text-slate-600 mt-1">Click to replace</p>
                    </div>
                  ) : (
                    <>
                      <div className="w-12 h-12 rounded-xl bg-slate-800/60 border border-slate-700/40 flex items-center justify-center mb-3 group-hover:bg-blue-950/40 group-hover:border-blue-700/40 transition-all">
                        <FileText className="w-6 h-6 text-slate-500 group-hover:text-blue-400 transition-colors" />
                      </div>
                      <p className="text-sm text-slate-400 font-medium">Drop denial letter here</p>
                      <p className="text-xs text-slate-600 mt-1">PNG, JPG, PDF · Gemini Vision × 3 ensemble</p>
                    </>
                  )}
                </div>

                {/* Auto-extraction status banner — appears immediately after upload */}
                {autoExtracting && (
                  <div className="flex items-center gap-2.5 rounded-xl bg-blue-950/30 border border-blue-800/40 px-3 py-2.5 text-xs text-blue-300">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0 text-blue-400" />
                    <div>
                      <p className="font-semibold">Auto-extracting document fields…</p>
                      <p className="text-[10px] text-blue-400/70 mt-0.5">Gemini Vision is reading your denial letter. All fields will fill automatically.</p>
                    </div>
                  </div>
                )}
                {!autoExtracting && image && patientName && (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-950/30 border border-emerald-800/40 px-3 py-2 text-xs text-emerald-300">
                    <CheckCircle className="w-4 h-4 shrink-0" />
                    <p className="font-semibold">Fields auto-filled from document. Review &amp; confirm in the Verification tab.</p>
                  </div>
                )}
                {!autoExtracting && image && !apiKey.trim() && (
                  <div className="flex items-center gap-2 rounded-xl bg-amber-950/30 border border-amber-800/40 px-3 py-2 text-xs text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <p>Enter your Gemini API Key above, then click <strong>Analyse &amp; Auto-Fill Fields</strong> to extract document data.</p>
                  </div>
                )}

                {/* Patient Name + Claim ID — show skeleton shimmer while extracting */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1 font-medium flex items-center gap-1.5">
                      Patient Name
                      {autoExtracting && <span className="text-[10px] text-blue-400 font-normal animate-pulse">extracting…</span>}
                      {!autoExtracting && patientName && <CheckCircle className="w-3 h-3 text-emerald-400" />}
                    </label>
                    <input
                      type="text"
                      className={`${inputCls} ${autoExtracting ? "animate-pulse bg-blue-950/20 border-blue-800/40" : ""}`}
                      value={patientName}
                      onChange={e => setPatientName(e.target.value)}
                      placeholder={autoExtracting ? "Extracting from document…" : "Patient full name"}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1 font-medium flex items-center gap-1.5">
                      Claim ID
                      {autoExtracting && <span className="text-[10px] text-blue-400 font-normal animate-pulse">extracting…</span>}
                      {!autoExtracting && claimId && <CheckCircle className="w-3 h-3 text-emerald-400" />}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        className={`flex-1 ${inputCls} font-mono ${autoExtracting ? "animate-pulse bg-blue-950/20 border-blue-800/40" : ""}`}
                        value={claimId}
                        onChange={e => setClaimId(e.target.value)}
                        placeholder={autoExtracting ? "Extracting from document…" : "Claim reference ID"}
                      />
                      {/* Streamlit/MotherDuck BI Analytics Link */}
                      <button
                        onClick={() => openBIAnalytics(claimId)}
                        disabled={!claimId.trim()}
                        className="shrink-0 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-3 py-2 rounded-lg flex items-center gap-1.5 transition-all shadow shadow-purple-900/30 text-xs font-semibold"
                        title="Open MotherDuck Analytics for this Claim"
                      >
                        <BarChart4 className="w-3.5 h-3.5" /> BI
                      </button>
                    </div>
                  </div>
                </div>

                {/* Global Jurisdiction Selector */}
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1 font-medium flex items-center gap-1.5">
                    <Globe className="w-3 h-3" />
                    Country / Jurisdiction
                  </label>
                  <select className={selectCls} value={country} onChange={e => setCountry(e.target.value)}>
                    {COUNTRIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                  <p className="text-[10px] text-slate-600 mt-1 leading-tight">
                    <strong>Applicable Laws:</strong> {JURISDICTION_HINT[country]}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {country === "United States" && (
                    <div><label className="block text-[11px] text-slate-500 mb-1 font-medium">Patient State (US Only)</label>
                      <select className={selectCls} value={patientState} onChange={e => setPatientState(e.target.value)}>
                        {US_STATES.map(s => <option key={s}>{s}</option>)}
                      </select>
                    </div>
                  )}
                  <div className={country === "United States" ? "" : "col-span-2"}>
                    <label className="block text-[11px] text-slate-500 mb-1 font-medium">Plan Type</label>
                    <select className={selectCls} value={planType} onChange={e => setPlanType(e.target.value)}>
                      {PLAN_TYPES.map(p => <option key={p}>{p}</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1 font-medium">Clinical Notes & Context <span className="text-slate-600">(used for regex pre-scan)</span></label>
                  <textarea rows={4} className={`${inputCls} resize-none`} value={clinicalNotes}
                    onChange={e => setClinicalNotes(e.target.value)}
                    placeholder="Include CPT codes, symptoms, and any prior treatment history…" />
                </div>

                <button onClick={executeIntakePhase} disabled={loading || autoExtracting}
                  className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-900/30 text-sm">
                  {autoExtracting
                    ? <><Loader2 className="w-4 h-4 animate-spin" />Auto-Extracting…</>
                    : loading
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Running Ensemble (3× parallel)…</>
                      : image
                        ? <><RefreshCw className="w-4 h-4" />Re-Analyse &amp; Auto-Fill Fields</>
                        : <><Play className="w-4 h-4 fill-current" />Analyse &amp; Auto-Fill Fields</>}
                </button>
              </section>
            )}

            {/* TAB 2 — VERIFICATION */}
            {currentTab === "verification" && (
              <section className="rounded-2xl border border-amber-800/30 bg-slate-900/50 backdrop-blur-sm p-5 space-y-4 shadow-xl shadow-black/20">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-950/60 border border-amber-800/40 flex items-center justify-center shrink-0">
                      <Edit className="w-4 h-4 text-amber-400" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-amber-300">Human Verification Gate</h2>
                      <p className="text-[10px] text-slate-500 mt-0.5">Review, edit, then confirm before generation</p>
                    </div>
                  </div>
                  {consensusConfidence !== null && (
                    <span className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${consensusConfidence >= 1.0 ? "text-emerald-400 bg-emerald-950/40 border-emerald-800/50"
                        : consensusConfidence >= 0.67 ? "text-amber-400 bg-amber-950/40 border-amber-800/50"
                          : "text-red-400 bg-red-950/40 border-red-800/50"}`}>
                      <BarChart2 className="w-3 h-3" />
                      {(consensusConfidence * 100).toFixed(0)}% consensus
                    </span>
                  )}
                </div>

                {/* HIPAA shield */}
                <div className="flex items-start gap-2.5 bg-emerald-950/20 border border-emerald-800/30 rounded-xl p-3 text-xs text-emerald-300">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span><strong>HIPAA Shield Active.</strong> Patient name, Claim ID, phone numbers &amp; DOBs are swapped with anonymous tokens before any cloud API call. Real values are restored locally in your browser.</span>
                </div>

                {consensusConfidence !== null && consensusConfidence < 1.0 && (
                  <div className="flex items-start gap-2 bg-amber-950/20 border border-amber-800/30 rounded-xl p-2.5 text-xs text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Models disagreed on {(100 - consensusConfidence * 100).toFixed(0)}% of fields. Verify highlighted values carefully.</span>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1 font-medium">Denied Procedure</label>
                    <input type="text" className={inputCls} value={verifiedProcedure} onChange={e => setVerifiedProcedure(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1 font-medium">
                      CPT / Billing Code
                      <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded font-normal ${consensusConfidence === 1.0 ? "bg-emerald-950/60 text-emerald-400" : "bg-amber-950/60 text-amber-400"}`}>
                        {consensusConfidence === 1.0 ? "✓ 3/3 agreed" : "⚠ verify"}
                      </span>
                    </label>
                    <input type="text" className={`${inputCls} font-mono text-blue-300 font-bold`} value={verifiedCode} onChange={e => setVerifiedCode(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1 font-medium">Denial Reason</label>
                    <textarea rows={3} className={`${inputCls} resize-none`} value={verifiedReason} onChange={e => setVerifiedReason(e.target.value)} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      ["ICD-10 Code", verifiedDiagnosis, setVerifiedDiagnosis],
                      ["Insurer", verifiedInsurer, setVerifiedInsurer],
                      ["Policy / Member ID", verifiedPolicyNumber, setVerifiedPolicyNumber],
                      ["Denial Date (MM/DD/YYYY)", verifiedDenialDate, setVerifiedDenialDate],
                      ["Patient Name", patientName, setPatientName],
                    ] as [string, string, (v: string) => void][]).map(([label, value, setter]) => (
                      <div key={label}>
                        <label className="text-[11px] text-slate-500 block mb-1 font-medium">{label}</label>
                        <input type="text" className={inputCls} value={value} onChange={e => setter(e.target.value)} />
                      </div>
                    ))}
                    {/* Claim ID — with MotherDuck BI Analytics button */}
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1 font-medium flex items-center justify-between">
                        Claim ID
                        <button
                          onClick={() => openBIAnalytics(claimId)}
                          disabled={!claimId.trim()}
                          className="flex items-center gap-1 text-[10px] font-semibold text-purple-400 hover:text-purple-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          title="Open MotherDuck Analytics for this Claim"
                        >
                          <BarChart4 className="w-3 h-3" /> BI Analytics ↗
                        </button>
                      </label>
                      <div className="flex gap-1.5">
                        <input type="text" className={`flex-1 ${inputCls} font-mono`} value={claimId} onChange={e => setClaimId(e.target.value)} />
                        <button
                          onClick={() => openBIAnalytics(claimId)}
                          disabled={!claimId.trim()}
                          className="shrink-0 bg-purple-700/60 hover:bg-purple-600/80 border border-purple-700/50 disabled:opacity-40 disabled:cursor-not-allowed text-purple-300 p-2 rounded-lg transition-all"
                          title="Open MotherDuck BI for this Claim"
                        >
                          <Database className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1 font-medium">Attending Notes / Case Nuances</label>
                    <textarea rows={3} className={`${inputCls} resize-none`} value={clinicalNotes} onChange={e => setClinicalNotes(e.target.value)} />
                  </div>
                  {/* logic code4 — GAPS config: state jurisdiction + ambient toggle */}
                  <div className="grid grid-cols-2 gap-3 bg-slate-950/40 border border-slate-800/50 rounded-xl p-3">
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1 font-medium flex items-center gap-1.5">
                        <Scale className="w-3 h-3 text-blue-400" /> State / Region (India · US · Global)
                      </label>
                      <select
                        className={selectCls}
                        value={selectedState}
                        onChange={e => setSelectedState(e.target.value)}
                      >
                        {GAPS_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="flex flex-col justify-center gap-2 pt-4">
                      <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 select-none">
                        <input
                          type="checkbox"
                          className="rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-0 focus:ring-offset-0"
                          checked={useAmbient}
                          onChange={e => setUseAmbient(e.target.checked)}
                        />
                        <Volume2 className="w-3.5 h-3.5 text-blue-400" />
                        Use Ambient Listening
                      </label>
                      <p className="text-[10px] text-slate-600 leading-snug">
                        Retrieves HIPAA-safe verbal transcripts from ambient clinical AI archives.
                      </p>
                    </div>
                  </div>
                  {hitlQuestion && (
                    <div className="space-y-2 bg-amber-950/20 border border-amber-800/30 rounded-xl p-3">
                      <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />Loophole Detected — Input Required</p>
                      <p className="text-xs text-amber-100 leading-relaxed">{hitlQuestion}</p>
                      <div className="flex items-center gap-2 text-[10px] text-slate-600"><Mic className="w-3 h-3" />Use Windows+H for voice dictation</div>
                      <textarea rows={2} placeholder="Your answer…" aria-label="HITL answer"
                        className={`${inputCls} resize-none focus:border-amber-500`}
                        value={hitlAnswer} onChange={e => setHitlAnswer(e.target.value)} />
                    </div>
                  )}
                </div>

                <div className="flex gap-3">
                  <button onClick={() => setCurrentTab("intake")}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm border border-slate-700/50 transition-all">
                    ← Back
                  </button>
                  <button onClick={executeGenerationPhase} disabled={loading}
                    className="flex-1 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-900/30 text-sm">
                    {loading ? <><Loader2 className="w-4 h-4 animate-spin" />Writing Appeal…</> : <><Check className="w-4 h-4" />Verify &amp; Launch Appeal Writer</>}
                  </button>
                </div>
              </section>
            )}

            {/* TAB 3 — GENERATION */}
            {currentTab === "generation" && (
              <div className="rounded-2xl border border-purple-800/30 bg-slate-900/50 backdrop-blur-sm p-6 space-y-4 shadow-xl shadow-black/20 text-center">
                <div className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center ${loading ? "bg-purple-950/60 animate-pulse" : finalOutput ? "bg-emerald-950/60" : "bg-slate-800/60"}`}>
                  {loading ? <Brain className="w-7 h-7 text-purple-400" /> : finalOutput ? <Award className="w-7 h-7 text-emerald-400" /> : <Sparkles className="w-7 h-7 text-slate-500" />}
                </div>
                <h3 className="font-bold text-base">{loading ? "Autonomous Agent Pipeline Running" : finalOutput ? "Appeal Package Ready" : "Waiting…"}</h3>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  {loading ? "Gemini is autonomously calling tools, drafting the letter, and running compliance assertions." : finalOutput ? "Review the compliance-audited appeal on the right." : "Initialising…"}
                </p>

                {(auditScore !== null || programmaticScore !== null) && (
                  <div className="grid grid-cols-2 gap-3 text-left">
                    {auditScore !== null && <ScoreBadge label="AI Audit Score" value={auditScore} />}
                    {programmaticScore !== null && <ScoreBadge label="Programmatic Score" value={programmaticScore} />}
                  </div>
                )}

                {assertionAttempts > 0 && (
                  <div className="text-xs text-slate-400 bg-slate-950/60 rounded-lg p-2.5 border border-slate-800/60 text-left">
                    <Activity className="w-3 h-3 inline mr-1 text-purple-400" />
                    <strong className="text-slate-300">Assertion loop:</strong> {assertionAttempts} draft{assertionAttempts > 1 ? "s" : ""} generated.
                  </div>
                )}
                {auditFeedback && (
                  <p className="text-xs text-slate-400 bg-slate-950/60 rounded-lg p-2.5 border border-slate-800/60 text-left">
                    <strong className="text-slate-300">Auditor:</strong> {auditFeedback}
                  </p>
                )}

                {/* Telemetry */}
                {(() => {
                  const a = steps.find(s => s.agent === "Auditor Agent" && s.status === "success");
                  const tools = a?.data?.toolsInvoked as string[] | undefined;
                  const tok = (a?.data?.telemetry as { totalTokensUsed?: number } | undefined)?.totalTokensUsed;
                  if (!tools && !tok && !gapsRounds) return null;
                  return (
                    <div className="text-xs bg-slate-950/60 rounded-lg p-2.5 border border-purple-900/30 text-left space-y-1">
                      {tools && <div><Zap className="w-3 h-3 inline mr-1 text-purple-400" /><strong className="text-slate-300">Tools invoked:</strong> <span className="font-mono text-purple-300">{tools.join(" → ")}</span></div>}
                      {tok && <div><strong className="text-slate-300">Tokens used:</strong> <span className="text-slate-400">{tok.toLocaleString()}</span></div>}
                      {gapsRounds > 0 && (
                        <div className="flex items-center gap-1.5">
                          <Swords className="w-3 h-3 text-red-400" />
                          <strong className="text-slate-300">GAPS rounds:</strong>
                          <span className="text-slate-400">{gapsRounds}</span>
                          {loopholeClosed
                            ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-800/40 text-emerald-400 font-bold">✓ Hardened</span>
                            : <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/50 border border-amber-800/40 text-amber-400 font-bold">Best-effort</span>
                          }
                        </div>
                      )}
                    </div>
                  );
                })()}

                <button onClick={() => setCurrentTab("verification")} className="text-xs text-blue-400 hover:underline">← Back to Verification</button>
              </div>
            )}

            {/* Evidence panel */}
            {(legalFrameworks.length > 0 || clinicalPapers.length > 0) && (
              <EvidencePanel frameworks={legalFrameworks} papers={clinicalPapers} />
            )}
            {darkPatterns.length > 0 && <DarkPatternPanel patterns={darkPatterns} score={darkScore} />}

          </>) /* end dashboardTab === "pipeline" */}
        </div>

        {/* ══ RIGHT COLUMN ═══════════════════════════════════════ */}
        <div className="space-y-4 flex flex-col">

          {/* Visual Agent State Graph — collapsible on all tabs */}
          <section className="rounded-2xl border border-slate-800/60 bg-slate-900/50 backdrop-blur-sm p-4 shadow-xl shadow-black/20">
            <div className="flex items-center gap-2 mb-3">
              <Brain className="w-4 h-4 text-purple-400" />
              <h2 className="text-sm font-bold text-slate-200">Live Agent State Graph</h2>
              <span className="text-[10px] text-slate-600 font-medium">React Flow DAG</span>
              {/* Collapse / Expand toggle — works on all tabs */}
              <button
                onClick={() => {
                  if (dashboardTab === "enterprise") {
                    setIsEntOverwatchOpen(v => !v);
                  } else {
                    setGraphCollapsed(v => !v);
                  }
                }}
                className={`flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border transition-all ml-auto ${(dashboardTab === "enterprise" ? !isEntOverwatchOpen : graphCollapsed)
                    ? "bg-blue-600 hover:bg-blue-500 text-white border-blue-500/50"
                    : "bg-slate-800/60 text-slate-400 border-slate-700/40 hover:text-slate-200 hover:bg-slate-700/60"
                  }`}
              >
                {(dashboardTab === "enterprise" ? !isEntOverwatchOpen : graphCollapsed)
                  ? <><ChevronDown className="w-3 h-3" /> Expand</>
                  : <><ChevronUp className="w-3 h-3" /> Collapse</>
                }
              </button>
            </div>

            {/* Graph body — hidden when collapsed */}
            {!(dashboardTab === "enterprise" ? !isEntOverwatchOpen : graphCollapsed) && (
              <AgentVisualGraph steps={steps} />
            )}
            {(dashboardTab === "enterprise" ? !isEntOverwatchOpen : graphCollapsed) && (
              <div className="flex items-center gap-2 py-0.5">
                <span className="w-2 h-2 rounded-full bg-slate-700" />
                <span className="text-[11px] text-slate-600 font-mono">Graph collapsed — click Expand to view live agent state</span>
              </div>
            )}

            {/* Pipeline Decision Trace + Governance Audit Log — only shown in Enterprise tab when expanded */}
            {dashboardTab === "enterprise" && isEntOverwatchOpen && (
              <>
                {/* Pipeline execution trace */}
                <div className="mt-4 pt-4 border-t border-slate-800/60 space-y-2">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-[9px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                      <Activity className="w-3 h-3 text-blue-400" /> Pipeline Decision Trace
                    </h4>
                    {entProcessing && <Loader2 className="w-3 h-3 text-blue-400 animate-spin" />}
                  </div>
                  {entPipelineLogs.length === 0 && !entProcessing ? (
                    <p className="text-[11px] text-slate-600 italic font-mono">Idle — launch the pipeline to see live telemetry.</p>
                  ) : (
                    <div className="space-y-1.5 font-mono text-[10px] text-slate-500 max-h-40 overflow-y-auto pr-1" style={{ scrollbarWidth: "thin", scrollbarColor: "#334155 transparent" }}>
                      {entPipelineLogs.map((log, i) => (
                        <div key={i} className="flex items-start gap-2">
                          {log.status === "running"
                            ? <Loader2 className="w-3 h-3 text-blue-400 animate-spin shrink-0 mt-0.5" />
                            : log.status === "error"
                              ? <AlertCircle className="w-3 h-3 text-rose-400 shrink-0 mt-0.5" />
                              : <CheckCircle className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />}
                          <span><strong className="text-slate-300">[{log.phase}]</strong> {log.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Governance Audit Log */}
                {entGovernance && (
                  <div className="mt-3 p-3 bg-slate-950/60 border border-slate-800/60 rounded-xl space-y-1.5 font-mono text-[9px] text-slate-500">
                    <p className="text-blue-400 font-bold mb-1 border-b border-slate-800 pb-1 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck className="w-3 h-3" /> Governance Audit Log
                    </p>
                    {([
                      ["AI Model", entGovernance.modelVersion],
                      ["Policy DB", entGovernance.policyVersion],
                      ["Prompt Template", entGovernance.promptVersion],
                      ["Appeal Template", entGovernance.appealTemplateVersion],
                    ] as [string, string][]).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2">
                        <span className="text-slate-600 shrink-0">{k}:</span>
                        <span className="text-slate-300 font-semibold text-right break-all">{v}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Text agent log */}
          <section className="rounded-2xl border border-slate-800/60 bg-slate-900/50 backdrop-blur-sm p-4 flex flex-col shadow-xl shadow-black/20">
            <div className="flex items-center gap-2 mb-3">
              <Database className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-bold text-slate-200">Agent Operation Log</h2>
              {loading && <span className="ml-auto flex items-center gap-1 text-[10px] text-blue-400"><Loader2 className="w-2.5 h-2.5 animate-spin" />Running</span>}
            </div>
            <div className="space-y-2 overflow-y-auto max-h-64 pr-1" role="log" aria-live="polite">
              {steps.length === 0
                ? <p className="text-slate-600 text-xs italic text-center py-6">Pipeline idle — start the swarm to see agents operate in real-time.</p>
                : steps.map((step, i) => <AgentCard key={`${step.agent}-${i}`} step={step} />)}
              <div ref={logEndRef} />
            </div>
          </section>

          {/* logic code4 — GAPS War-Room adversarial loop log */}
          {(adversarialLog.length > 0 || gapsRounds > 0) && (
            <GAPSWarRoomLog
              adversarialLog={adversarialLog}
              gapsRounds={gapsRounds}
              loopholeClosed={loopholeClosed}
            />
          )}

          {/* Final appeal output — Mission Control Dispatch Panel (logic code6) */}
          {finalOutput && (
            <section className="rounded-2xl border border-emerald-800/30 bg-slate-900/50 backdrop-blur-sm p-4 flex flex-col space-y-3 shadow-xl shadow-black/20">

              {/* ── Header row: title + dispatch buttons ── */}
              <div className="flex items-start justify-between flex-wrap gap-3 border-b border-slate-800/60 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-sm font-bold text-slate-200">Appeal Package Compiled — Mission Control</h2>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-0.5 ml-6">Select dispatch methodology or review below.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {/* Copy */}
                  <button onClick={copyAppeal} aria-label="Copy"
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700/50 transition-all">
                    {copied ? <><Check className="w-3 h-3" />Copied!</> : <><Copy className="w-3 h-3" />Copy</>}
                  </button>
                  {/* PDF */}
                  <button onClick={() => downloadAsPDF(finalOutput, claimId)} aria-label="Download PDF"
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white transition-all shadow shadow-emerald-900/30">
                    <Download className="w-3 h-3" /> PDF
                  </button>
                  {/* EDI 275 */}
                  <button onClick={handleEDIDispatch} disabled={ediDispatching || ediSent}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-[0_0_12px_rgba(59,130,246,0.25)] ${ediSent ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/50" : "bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white"
                      }`}>
                    {ediDispatching ? <><Loader2 className="w-3 h-3 animate-spin" />Sending…</>
                      : ediSent ? <><CheckCircle className="w-3 h-3" />EDI Sent</>
                        : <><Database className="w-3 h-3" />EDI 275</>}
                  </button>
                  {/* e-Fax */}
                  <button onClick={handleFaxDispatch} disabled={faxDispatching || faxSent}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all border ${faxSent ? "bg-emerald-950/60 text-emerald-400 border-emerald-800/50" : "bg-slate-800 hover:bg-slate-700 border-slate-600 disabled:opacity-60 text-slate-200"
                      }`}>
                    {faxDispatching ? <><Loader2 className="w-3 h-3 animate-spin" />Faxing…</>
                      : faxSent ? <><CheckCircle className="w-3 h-3" />Fax Sent</>
                        : <><Printer className="w-3 h-3" />e-Fax</>}
                  </button>
                  {/* MotherDuck BI */}
                  <button onClick={() => openBIAnalytics(claimId)} disabled={!claimId.trim()}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-purple-700/50 hover:bg-purple-600/70 border border-purple-700/50 text-purple-300 disabled:opacity-40 transition-all"
                    title="Open MotherDuck Analytics">
                    <BarChart4 className="w-3 h-3" /> BI
                  </button>
                </div>
              </div>

              {/* ── Split view: Legal appeal (2/3) + Patient portal (1/3) ── */}
              <div className="grid grid-cols-3 gap-3 min-h-[320px]">

                {/* Legal appeal text */}
                <div className="col-span-2 flex flex-col rounded-xl bg-slate-950/60 border border-slate-800/60 p-3 overflow-hidden">
                  <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest mb-2 font-mono">Payer Transmittal (Legal / Clinical)</p>
                  <div className="flex-1 overflow-y-auto max-h-72">
                    <pre className="font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">{finalOutput}</pre>
                  </div>
                </div>

                {/* Patient portal column */}
                <div className="col-span-1 flex flex-col gap-3">
                  {/* MyChart message */}
                  <div className="flex-1 rounded-xl bg-blue-950/20 border border-blue-900/30 p-3 flex flex-col space-y-2">
                    <h3 className="text-[10px] font-bold text-blue-400 uppercase tracking-widest flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5" /> Patient Portal SMS
                    </h3>
                    <div className="flex-1 rounded-lg bg-slate-900/80 border border-slate-700/50 p-2.5 text-[11px] text-slate-300 leading-relaxed space-y-1.5">
                      <p>Hi {(patientName || "Patient").split(" ")[0]}, we saw that <strong>{verifiedInsurer || "your insurer"}</strong> recently sent you a letter about your <strong>{verifiedProcedure || "claim"}</strong>.</p>
                      <p><strong className="text-emerald-400">Please do not worry — you do not owe this balance.</strong></p>
                      <p>Our clinical team has already drafted a comprehensive medical appeal on your behalf. We will handle the fight and update you when resolved.</p>
                    </div>
                    <button onClick={handleMyChartPush} disabled={chartPushing || chartSent}
                      className={`flex items-center justify-center gap-1.5 w-full py-2 rounded-lg text-xs font-bold transition-all ${chartSent ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/50" : "bg-blue-700 hover:bg-blue-600 disabled:opacity-60 text-white border border-blue-600/50"
                        }`}>
                      {chartPushing ? <><Loader2 className="w-3 h-3 animate-spin" />Pushing…</>
                        : chartSent ? <><CheckCircle className="w-3 h-3" />Sent to MyChart</>
                          : <><Send className="w-3 h-3" />Push to MyChart</>}
                    </button>
                  </div>

                  {/* HIPAA badge */}
                  <div className="rounded-xl bg-emerald-950/20 border border-emerald-900/30 p-3 flex items-center gap-2.5">
                    <ShieldCheck className="w-6 h-6 text-emerald-500 shrink-0" />
                    <div>
                      <p className="text-[11px] font-bold text-emerald-400">HIPAA Compliant</p>
                      <p className="text-[10px] text-slate-500">PHI locally redacted &amp; secured before any API call.</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── P2P Cheat Sheet ── */}
              <div className="rounded-xl border border-blue-800/30 bg-blue-950/10 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-blue-400" />
                    <div>
                      <p className="text-xs font-bold text-blue-300">P2P Negotiation Cheat Sheet</p>
                      <p className="text-[10px] text-slate-500">Qlaimoza simulates the insurance medical director &amp; gives you exact rebuttals</p>
                    </div>
                  </div>
                  <button onClick={generateP2PSheet} disabled={p2pLoading}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 disabled:opacity-50 text-white transition-all shadow shadow-blue-900/30">
                    {p2pLoading ? <><Loader2 className="w-3 h-3 animate-spin" />Generating…</> : <><Sparkles className="w-3 h-3" />Generate Cheat Sheet</>}
                  </button>
                </div>
                {showP2P && (
                  <div className="space-y-2">
                    {p2pLoading && !p2pSheet && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-950/40 rounded-lg p-3">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                        Simulating insurance arguments and crafting cited rebuttals…
                      </div>
                    )}
                    {p2pSheet && (
                      <div className="bg-slate-950/60 border border-blue-900/30 rounded-xl p-3 max-h-72 overflow-y-auto">
                        <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">{p2pSheet}</pre>
                      </div>
                    )}
                    {p2pSheet && (
                      <button onClick={() => {
                        const blob = new Blob([p2pSheet], { type: "text/plain" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url; a.download = `P2P_CheatSheet_${claimId}.txt`; a.click();
                        URL.revokeObjectURL(url);
                      }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700/50 transition-all">
                        <Download className="w-3 h-3" /> Download Cheat Sheet
                      </button>
                    )}
                  </div>
                )}
              </div>

              <p className="text-[10px] text-slate-600 text-center">
                Generated by Qlaimoza v4.0 · PII redacted before cloud processing · Not legal advice
              </p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
