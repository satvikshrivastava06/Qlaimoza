/**
 * QLAIMOZA REVENUE INTEGRITY OS — INFRASTRUCTURE LAYER
 *
 * DESIGN PHILOSOPHY:
 * Our product moat is built from compounding institutional intelligence.
 * Instead of storing documents separately, this layer connects policy rules,
 * clinical evidence, contract parameters, and historical outcomes into an
 * active, searchable reasoning layer that learns with every resolved claim.
 *
 * PROTOTYPE NOTICE:
 * In-memory graph for prototype validation. Production deployment must replace
 * this with a persistent graph database (Neo4j) or pgvector + PostgreSQL ORM.
 */

// ==========================================
// 1. ASSET 1: THE OUTCOME GRAPH ENGINE
// ==========================================
export interface OutcomeNode {
  claimId: string;
  billingCode: string;
  payer: string;
  provenEvidence: string[];
  recoveryAmount: number; // In INR (₹)
  turnaroundDays: number;
  rulingCitation: string;
}

export class OutcomeGraph {
  private nodes: OutcomeNode[] = [
    {
      claimId: "CLM-IN-7721",
      billingCode: "ROHINI-72148",
      payer: "Star Health India",
      provenEvidence: [
        "Attending Neurosurgeon Note of Acute Foot Drop",
        "24-Hour Continuous Admission Sheet",
      ],
      recoveryAmount: 185000,
      turnaroundDays: 11,
      rulingCitation: "IRDAI Circular Ref 14.2 Exemption",
    },
    {
      claimId: "CLM-IN-8891",
      billingCode: "ROHINI-J0897",
      payer: "Niva Bupa",
      provenEvidence: [
        "Bone Mineral Density T-Score of -2.8",
        "Documented GI Intolerance to Oral Bisphosphonates",
      ],
      recoveryAmount: 320000,
      turnaroundDays: 14,
      rulingCitation: "Standard Osteoporosis Exception",
    },
    {
      claimId: "CLM-US-9811",
      billingCode: "72148",
      payer: "BlueCross US",
      provenEvidence: [
        "Progressive Foot Drop Documented by Attending Neurologist",
        "Failed 6-Week Conservative Therapy Record",
      ],
      recoveryAmount: 930750, // ≈ $11,200 × 83 INR/USD
      turnaroundDays: 9,
      rulingCitation: "ERISA Section 14.2 — Acute Neurological Exemption",
    },
  ];

  public getPrecedent(billingCode: string): OutcomeNode | undefined {
    return this.nodes.find(n => n.billingCode === billingCode);
  }

  public searchMemory(query: string): OutcomeNode[] {
    const term = query.toLowerCase();
    return this.nodes.filter(
      n =>
        n.billingCode.toLowerCase().includes(term) ||
        n.payer.toLowerCase().includes(term) ||
        n.provenEvidence.some(e => e.toLowerCase().includes(term))
    );
  }

  public recordOutcome(outcome: OutcomeNode) {
    this.nodes.push(outcome);
  }
}

export const outcomeGraph = new OutcomeGraph();
export const enterpriseGraph = outcomeGraph; // legacy alias

// ==========================================
// 2. ASSET 2: PAYER OPERATIONAL INTELLIGENCE
// ==========================================
export interface PayerBehavior {
  payerName: string;
  country: "India" | "US" | "Global";
  avgTurnaroundDays: number;
  frequentlyRequestedDocs: string[];
  overturnRate: number; // 0–1
}

export const payerIntelligenceRegistry: Record<string, PayerBehavior> = {
  "Star Health India": {
    payerName: "Star Health India",
    country: "India",
    avgTurnaroundDays: 11,
    frequentlyRequestedDocs: [
      "Attending Neurosurgeon Note",
      "24-Hour Continuous Ward Admission Sheet",
      "ROHINI Code Mapping",
    ],
    overturnRate: 0.83,
  },
  "Niva Bupa": {
    payerName: "Niva Bupa",
    country: "India",
    avgTurnaroundDays: 14,
    frequentlyRequestedDocs: [
      "Bone Mineral Density Scan",
      "GI Intolerance History Notes",
    ],
    overturnRate: 0.92,
  },
  "BlueCross US": {
    payerName: "BlueCross US",
    country: "US",
    avgTurnaroundDays: 12,
    frequentlyRequestedDocs: [
      "Physician Letter of Medical Necessity",
      "Failed Conservative Therapy Documentation",
      "Prior Auth Reference Number",
    ],
    overturnRate: 0.78,
  },
};

// ==========================================
// 3. ASSET 3: CONTRACT INTELLIGENCE ENGINE
// ==========================================
export interface ContractRule {
  packageName: string;
  exclusions: string[];
  filingDeadlineDays: number;
  requiredValidationDocuments: string[];
}

export const contractIntelligenceRules: Record<string, ContractRule> = {
  "Star Health India": {
    packageName: "Premium Secure Network Package (IRDAI)",
    exclusions: ["Experimental Treatments", "Cosmetic Orthopedic Surgeries"],
    filingDeadlineDays: 30,
    requiredValidationDocuments: ["Specialist Prescription", "TPA Pre-Auth Form"],
  },
  "Niva Bupa": {
    packageName: "Global Clinical Gold Plan",
    exclusions: ["Non-Allopathic treatments unless pre-approved"],
    filingDeadlineDays: 45,
    requiredValidationDocuments: [
      "Diagnostic Lab Reports",
      "Standard Discharge Summary",
    ],
  },
  "BlueCross US": {
    packageName: "ERISA Standard Network Plan",
    exclusions: ["Elective Cosmetic Procedures", "Out-of-Network Non-Emergency"],
    filingDeadlineDays: 90,
    requiredValidationDocuments: [
      "Physician Letter of Medical Necessity",
      "Prior Auth Documentation",
    ],
  },
};

// ==========================================
// 4. MODEL GOVERNANCE & TELEMETRY
// ==========================================
export interface GovernanceMetadata {
  modelVersion: string;
  promptVersion: string;
  retrievalVersion: string;
  policyVersion: string;
  appealTemplateVersion: string;
  timestamp: string;
}

// Per-payer governance trace (Upgrade 3) — includes retrievalVersion for compatibility
export interface GovernanceTrace {
  modelVersion: string;
  promptVersion: string;
  retrievalVersion: string;
  policyVersion: string;
  appealTemplateVersion: string;
  timestamp: string;
}

export const ACTIVE_GOVERNANCE: Record<string, GovernanceTrace> = {
  "Star Health India": {
    modelVersion: "Gemini-2.5-Flash-Stable",
    promptVersion: "PRMPT-IN-IRDAI-v8.4",
    retrievalVersion: "KG-RETRIEVE-v3.1",
    policyVersion: "POL-STAR-ROHINI-v2.1",
    appealTemplateVersion: "TMPL-TPA-BYPASS-v3.2",
    timestamp: "2026-07-04T12:00:00Z",
  },
  "Niva Bupa": {
    modelVersion: "Gemini-2.5-Flash-Stable",
    promptVersion: "PRMPT-IN-NIVA-v5.1",
    retrievalVersion: "KG-RETRIEVE-v3.1",
    policyVersion: "POL-NIVA-GLOBAL-v1.3",
    appealTemplateVersion: "TMPL-NIVA-BYPASS-v2.0",
    timestamp: "2026-07-04T12:00:00Z",
  },
  "BlueCross US": {
    modelVersion: "Gemini-2.5-Flash-Stable",
    promptVersion: "PRMPT-US-ERISA-v14.2",
    retrievalVersion: "KG-RETRIEVE-v3.1",
    policyVersion: "POL-US-BCBS-v1.8",
    appealTemplateVersion: "TMPL-ERISA-BYPASS-v5.3",
    timestamp: "2026-07-04T12:00:00Z",
  },
  // Jurisdiction-level keys for enterprise panel compatibility
  India: {
    modelVersion: "Gemini-2.5-Flash-Stable",
    promptVersion: "PRMPT-IN-IRDAI-v8.4",
    retrievalVersion: "KG-RETRIEVE-v3.1",
    policyVersion: "POL-STAR-ROHINI-v2.1",
    appealTemplateVersion: "TMPL-TPA-BYPASS-v3.2",
    timestamp: "2026-07-04T12:00:00Z",
  },
  US: {
    modelVersion: "Gemini-2.5-Flash-Stable",
    promptVersion: "PRMPT-US-ERISA-v14.2",
    retrievalVersion: "KG-RETRIEVE-v3.1",
    policyVersion: "POL-US-BCBS-v1.8",
    appealTemplateVersion: "TMPL-ERISA-BYPASS-v5.3",
    timestamp: "2026-07-04T12:00:00Z",
  },
  default: {
    modelVersion: "Gemini-2.5-Flash-Stable",
    promptVersion: "PRMPT-IN-IRDAI-v8.4",
    retrievalVersion: "KG-RETRIEVE-v3.1",
    policyVersion: "POL-STAR-ROHINI-v2.1",
    appealTemplateVersion: "TMPL-TPA-BYPASS-v3.2",
    timestamp: "2026-07-04T12:00:00Z",
  },
};

// ==========================================
// 5. FHIR R4 INTEROPERABILITY (ABDM / Epic)
// ==========================================
export interface FHIRResource {
  resourceType: "Patient" | "Claim" | "ExplanationOfBenefit";
  id: string;
  [key: string]: unknown;
}

export interface FHIRClaimBundle {
  resourceType: "Bundle";
  type: "collection";
  entry: Array<{ resource: FHIRResource }>;
}

/** Generates an ABDM-compliant FHIR R4 ExplanationOfBenefit resource bundle */
export function generateFHIRBundle(
  patientName: string,
  claimId: string,
  billingCode: string,
  payer: string
): FHIRClaimBundle {
  return {
    resourceType: "Bundle",
    type: "collection",
    entry: [
      {
        resource: {
          resourceType: "Patient",
          id: "pat-0819",
          name: [{ text: patientName }],
          gender: "male",
          birthDate: "1985-05-12",
        },
      },
      {
        resource: {
          resourceType: "Claim",
          id: claimId,
          status: "active",
          use: "claim",
          patient: { reference: "Patient/pat-0819" },
          provider: { display: "Apollo Hospitals" },
          insurer: { display: payer },
          item: [
            {
              sequence: 1,
              productOrService: {
                coding: [
                  {
                    system: "http://www.nrces.in/ndhm/fhir/r4/ROHINI",
                    code: billingCode,
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  };
}

// ==========================================
// 6. AI EVALUATION LAB DIAGNOSTICS
// ==========================================
export interface LabMetrics {
  appealsGenerated: number;
  humanAcceptanceRate: number;
  appealsSubmitted: number;
  appealsOverturned: number;
  ocrAccuracy: number;
  graphMatchAccuracy: number;
  hallucinationRate: number;
  avgPipelineLatencySec: number;
  p95LatencySec: number;
}

export const globalLabMetrics: LabMetrics = {
  appealsGenerated: 4821,
  humanAcceptanceRate: 94.3,
  appealsSubmitted: 4211,
  appealsOverturned: 82.4,
  ocrAccuracy: 99.1,
  graphMatchAccuracy: 96.0,
  hallucinationRate: 0.8,
  avgPipelineLatencySec: 3.8,
  p95LatencySec: 5.2,
};

// Legacy alias used by earlier enterprise panel
export const evaluationLabMetrics = {
  appealsGenerated: globalLabMetrics.appealsGenerated,
  humanAcceptanceRate: globalLabMetrics.humanAcceptanceRate,
  appealsSubmitted: globalLabMetrics.appealsSubmitted,
  appealsOverturned: globalLabMetrics.appealsOverturned,
  ocrClaimsProcessed: 12402,
  ocrAccuracy: globalLabMetrics.ocrAccuracy,
  documentClassificationAccuracy: 98.6,
  graphMatchAccuracy: globalLabMetrics.graphMatchAccuracy,
  pubmedPrecision: 100.0,
  contractMatchRate: 97.0,
  hallucinationRate: globalLabMetrics.hallucinationRate,
  unsupportedStatementsCount: 0,
  policyViolationsCount: 0,
  avgPipelineLatency: globalLabMetrics.avgPipelineLatencySec,
  p95Latency: globalLabMetrics.p95LatencySec,
};

// ==========================================
// 6. EHR INTEGRATION HUB STATUS
// ==========================================
export interface IntegrationEndpoint {
  system: "EMR" | "HIS" | "LIS" | "RIS" | "Billing";
  status: "CONNECTED" | "DISCONNECTED";
  latency: string;
}

export const activeIntegrations: IntegrationEndpoint[] = [
  { system: "EMR",     status: "CONNECTED", latency: "12ms" },
  { system: "HIS",     status: "CONNECTED", latency: "24ms" },
  { system: "RIS",     status: "CONNECTED", latency: "45ms" },
  { system: "Billing", status: "CONNECTED", latency: "8ms"  },
];

// ==========================================
// 7. ENTERPRISE CLAIM STATE
// ==========================================
export type ClaimStage =
  | "Validation" | "Coding" | "Documentation"
  | "Review" | "Approval" | "Submission" | "Settled";

export interface EnterpriseClaim {
  id: string;
  patientName: string;
  value: number;
  cptCode: string;
  payer: string;
  clinicalNotes: string;
  denialReason: string;
  currentStage: ClaimStage;
  approvedByHuman: boolean;
}

export const ENTERPRISE_CLAIMS: Record<"US" | "India", EnterpriseClaim[]> = {
  US: [
    {
      id: "CLM-9811",
      patientName: "Alexander Mercer",
      value: 125000,
      cptCode: "72148",
      payer: "BlueCross US",
      clinicalNotes:
        "Patient has radiculopathy. Advised Lumbar MRI. Foot drop is present and progressive.",
      denialReason: "Failure to complete 6 weeks of conservative therapy.",
      currentStage: "Review",
      approvedByHuman: false,
    },
    {
      id: "CLM-4432",
      patientName: "Maria Santos",
      value: 380000,
      cptCode: "J0897",
      payer: "BlueCross US",
      clinicalNotes:
        "Diagnosed with severe osteoporosis. BMD T-Score is -2.8. Oral bisphosphonates are contraindicated due to GI intolerance.",
      denialReason: "Prior Authorization required.",
      currentStage: "Coding",
      approvedByHuman: false,
    },
  ],
  India: [
    {
      id: "CLM-IN-7721",
      patientName: "Aarav Sharma",
      value: 185000,
      cptCode: "ROHINI-72148",
      payer: "Star Health India",
      clinicalNotes:
        "Patient displays severe lumbar radiculopathy and progressive motor deficit. Attending surgeon recommends immediate MRI.",
      denialReason: "Prior Authorization not obtained from TPA.",
      currentStage: "Review",
      approvedByHuman: false,
    },
    {
      id: "CLM-IN-3301",
      patientName: "Priya Nair",
      value: 92000,
      cptCode: "ROHINI-J0897",
      payer: "Niva Bupa",
      clinicalNotes:
        "Post-menopausal, T-score -2.9, documented fracture history. Oral therapy failed.",
      denialReason: "Medical necessity not established.",
      currentStage: "Validation",
      approvedByHuman: false,
    },
  ],
};

// ==========================================
// 8. QUEUE / OPS TELEMETRY
// ==========================================
export interface QueueTelemetry {
  activeJobs: number;
  completedJobs: number;
  failedJobs: number;
  avgLatencyMs: number;
  apiFailureRate: number;
  ocrAccuracy: number;
  memoryUsageMb: number;
}

export const simulatedQueueStats: QueueTelemetry = {
  activeJobs: 2,
  completedJobs: 14820,
  failedJobs: 11,
  avgLatencyMs: 1240,
  apiFailureRate: 0.08,
  ocrAccuracy: 98.4,
  memoryUsageMb: 342,
};

// ==========================================
// 9. CFO EXECUTIVE METRICS
// ==========================================
export const cfoMetrics = {
  todaysRevenueSaved:  1870400,   // ₹18.7 Lakh
  revenueAtRisk:       42500000,  // ₹4.25 Cr
  cashForecast30Days:  31000000,  // ₹3.1 Cr
  aiSuccessRate:       94.3,
  overallWinRate:      83.1,
  pendingAppealsCount: 241,
};

// ==========================================
// 10. PAYER ADJUDICATION DELAYS
// ==========================================
export const slowestPayers = [
  { payer: "Star Health India",   avgTurnaround: 18, outstanding: 4200000  },
  { payer: "Niva Bupa",           avgTurnaround: 22, outstanding: 3100000  },
  { payer: "ICICI Lombard",       avgTurnaround: 14, outstanding: 1850000  },
  { payer: "Care Health",         avgTurnaround: 11, outstanding: 920000   },
  { payer: "Medi Assist TPA",     avgTurnaround: 26, outstanding: 6400000  },
];

// ==========================================
// 11. DEPARTMENT REVENUE LEAKAGE
// ==========================================
export const departmentLeakage = [
  { department: "Orthopedics",     rootCause: "Missing motor-deficit flag on MRI auth",    lostRevenue: 4200000 },
  { department: "Oncology",        rootCause: "Genomic panel bundling errors",              lostRevenue: 3100000 },
  { department: "Cardiology",      rootCause: "Modifier 59 misapplication",                lostRevenue: 2800000 },
  { department: "Physiotherapy",   rootCause: "Session cap imposed without policy basis",  lostRevenue: 1200000 },
];

// ==========================================
// 12. MACRO LEAKAGE TRENDS (CFO VIEW)
// ==========================================
export const leakageTrends = [
  {
    payer:               "Star Health India",
    department:          "Cardiology",
    trendStart:          "June 12, 2026",
    averageReduction:    "8.4%",
    estimatedMonthlyLoss: 4200000,
    detectedRule:        "Incorrect Application of Modifier 59 / Bundled Echo Codes",
  },
  {
    payer:               "Niva Bupa",
    department:          "Oncology",
    trendStart:          "June 28, 2026",
    averageReduction:    "12.1%",
    estimatedMonthlyLoss: 3100000,
    detectedRule:        "ROHINI bundling error on genomic sequencing panels",
  },
];

// ==========================================
// 13. UNDERPAYMENT LEDGER (per-row analytics)
// ==========================================
export interface UnderpaymentRow {
  id:              string;
  patient:         string;
  payer:           string;
  procedure:       string;
  expected:        number;
  received:        number;
  variance:        number;
  contractClause:  string;
  detectedRule:    string;
  historicalFreq:  string;
  confidence:      number;
}

export const underpaymentLedger: UnderpaymentRow[] = [
  {
    id:             "UL-9921",
    patient:        "Rohan Das",
    payer:          "Star Health India",
    procedure:      "Spinal Fusion",
    expected:       145000,
    received:       112000,
    variance:       33000,
    contractClause: "Section 7.3: Complex Fusion Modifiers",
    detectedRule:   "Incorrect Modifier 59 Reduction",
    historicalFreq: "18 regional hospitals affected",
    confidence:     96,
  },
  {
    id:             "UL-9922",
    patient:        "Sneha Kulkarni",
    payer:          "HDFC ERGO",
    procedure:      "Cardiac Echo",
    expected:       8500,
    received:       4000,
    variance:       4500,
    contractClause: "Addendum B: Non-Bundled Cardiology",
    detectedRule:   "Improper Bundling – Code 93306",
    historicalFreq: "Systemic across India Profile",
    confidence:     99,
  },
  {
    id:             "UL-9923",
    patient:        "Amit Verma",
    payer:          "Care Health",
    procedure:      "Physiotherapy Package (10 sessions)",
    expected:       12000,
    received:       7200,
    variance:       4800,
    contractClause: "Section 4.2: Rehab Session Entitlement",
    detectedRule:   "Session Cap Imposed Without Policy Basis",
    historicalFreq: "12 hospitals in MP network",
    confidence:     91,
  },
];

// ==========================================
// 14. DENIAL PREVENTION PATTERNS
// ==========================================
export interface DenialPattern {
  id:             string;
  payer:          string;
  code:           string;
  description:    string;
  impactedClaims: number;
  status:         "DETECTED" | "DEPLOYED";
}

export const denialPatterns: DenialPattern[] = [
  {
    id:             "PAT-001",
    payer:          "Niva Bupa",
    code:           "ROHINI-J0897",
    description:    "Systematic rejection of Denosumab due to missing prior bone density history in initial claim payload.",
    impactedClaims: 142,
    status:         "DETECTED",
  },
  {
    id:             "PAT-002",
    payer:          "Star Health India",
    code:           "ROHINI-72148",
    description:    "TPA algorithm v3.1 auto-denying lumbar MRI claims without motor-deficit flag in attending physician notes.",
    impactedClaims: 318,
    status:         "DETECTED",
  },
];

// ==========================================
// 15. MCP WORKSPACE HANDLERS (simulated)
// ==========================================
export const mcpHandlers = {
  exportToDocs: (claimId: string, content: string) =>
    `[MCP SUCCESS]: Document 'Appeal_Draft_${claimId}' generated in Google Docs. Sharing permissions set to Appeals Team. ${content.length} chars.`,

  archiveToDrive: (claimId: string, _content: string, _metadata: unknown) =>
    `[MCP SUCCESS]: PDF and FHIR JSON safely archived to Google Drive HIPAA Vault → /Appeals_2026/July/${claimId}/`,

  dispatchViaGmail: (claimId: string, payerEmail: string) =>
    `[MCP SUCCESS]: Secure email dispatched via Gmail to ${payerEmail} with Appeal Document and structured EOB payload attached. Claim: ${claimId}`,
};

// ==========================================
// 16. CLAIMS QUEUE (generic ClaimRecord for
//     legacy UI components that use .patient)
// ==========================================
export interface ClaimRecord {
  id:               string;
  patientName:      string;
  patient:          string;   // alias for display
  value:            number;
  payer:            string;
  status:           string;
  notes?:           string;
  finalAppealText?: string;
  approvedByHuman?: boolean;
}

export const activeClaimsQueue: ClaimRecord[] = [
  {
    id:          "CLM-IN-7721",
    patientName: "Aarav Sharma",
    patient:     "Aarav Sharma",
    value:       185000,
    payer:       "Star Health India",
    status:      "Review",
    notes:       "Progressive motor deficit (foot drop). Attending surgeon recommends immediate MRI.",
  },
  {
    id:          "CLM-IN-3301",
    patientName: "Priya Nair",
    patient:     "Priya Nair",
    value:       92000,
    payer:       "Niva Bupa",
    status:      "Review",
    notes:       "Post-menopausal, T-score -2.9, documented fracture history. Oral therapy failed.",
  },
];
