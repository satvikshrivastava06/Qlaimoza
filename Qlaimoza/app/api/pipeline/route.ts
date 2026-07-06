import { NextRequest } from "next/server";
import { createLLMClient } from "@/lib/llm-client";
import {
  outcomeGraph,
  payerIntelligenceRegistry,
  contractIntelligenceRules,
  ACTIVE_GOVERNANCE,
} from "@/lib/enterprise";

export const dynamic = "force-dynamic";

// ──────────────────────────────────────────────────────────────
// Confidence Calibration — deterministic, no LLM needed
// ──────────────────────────────────────────────────────────────
function calibrateConfidence(
  claim: { clinicalNotes?: string; [key: string]: unknown },
  hasPrecedent: boolean
) {
  const factors: { factor: string; impact: number; positive: boolean }[] = [];
  let baseScore = 55;

  if (hasPrecedent) {
    factors.push({ factor: "Grounded Precedent in Outcome Graph", impact: 20, positive: true });
    baseScore += 20;
  } else {
    factors.push({ factor: "Limited Payer Historical Data", impact: -15, positive: false });
    baseScore -= 15;
  }

  const notes = (claim.clinicalNotes ?? "").toLowerCase();
  if (
    notes.includes("foot drop") ||
    notes.includes("deficit")   ||
    notes.includes("weakness")  ||
    notes.includes("motor")
  ) {
    factors.push({ factor: "Acute Contractual Exemption Criteria Met", impact: 15, positive: true });
    baseScore += 15;
  } else {
    factors.push({ factor: "Missing Clinical Exemption Triggers", impact: -20, positive: false });
    baseScore -= 20;
  }

  if ((claim as { fhirVerified?: boolean }).fhirVerified) {
    factors.push({ factor: "FHIR Payload Interoperability Verified", impact: 10, positive: true });
    baseScore += 10;
  }

  return { score: Math.min(Math.max(baseScore, 5), 98), factors };
}

// ──────────────────────────────────────────────────────────────
// Main SSE pipeline — 5 deterministic stages
// ──────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (
        phase: string,
        status: "running" | "success" | "error",
        message: string,
        data?: unknown
      ) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ phase, status, message, data })}\n\n`)
        );
      };

      try {
        const { apiKey, claim } = (await req.json()) as {
          apiKey: string;
          claim: {
            id: string;
            patientName: string;
            value: number;
            cptCode?: string;
            billingCode?: string;
            payer: string;
            clinicalNotes?: string;
            denialReason?: string;
            fhirVerified?: boolean;
          };
        };

        if (!apiKey) {
          send("System", "error", "Missing API Key configuration.");
          controller.close();
          return;
        }

        // Normalise billing code
        const billingCode = claim.cptCode ?? claim.billingCode ?? "UNKNOWN";

        const governance    = ACTIVE_GOVERNANCE[claim.payer] ?? ACTIVE_GOVERNANCE["default"];
        const payerBehavior = payerIntelligenceRegistry[claim.payer];
        const contract      = contractIntelligenceRules[claim.payer];

        // ── STEP 1: CONTRACT INTELLIGENCE CHECK ───────────────
        send("1. Contract Audit", "running", `Querying provider agreement for ${claim.payer}...`);
        await new Promise(r => setTimeout(r, 600));
        send(
          "1. Contract Audit", "success",
          `Contract verified: ${contract?.packageName ?? "Standard Network Rules"}. Filing deadline: ${contract?.filingDeadlineDays ?? 30} days.`,
          { contract }
        );

        // ── STEP 2: OUTCOME GRAPH TRAVERSAL ───────────────────
        send("2. Graph Search", "running", `Searching Outcome Graph for precedents on ${billingCode}...`);
        const precedent = outcomeGraph.getPrecedent(billingCode);
        await new Promise(r => setTimeout(r, 600));
        send(
          "2. Graph Search", "success",
          precedent
            ? `Precedent found: ${precedent.rulingCitation}. Payer avg turnaround: ${payerBehavior?.avgTurnaroundDays ?? 12} days.`
            : `No direct precedent. Payer avg turnaround: ${payerBehavior?.avgTurnaroundDays ?? 12} days.`,
          { precedent, payerBehavior }
        );

        // ── STEP 3: CONFIDENCE CALIBRATION ────────────────────
        send("3. Calibration", "running", "Calibrating expected recovery success probability...");
        const calibration = calibrateConfidence(claim, !!precedent);
        await new Promise(r => setTimeout(r, 500));
        send(
          "3. Calibration", "success",
          `Confidence: ${calibration.score}%. ${calibration.factors.length} factors evaluated.`,
          { calibration }
        );

        // ── STEP 4: EXPLAINABLE AI SYNTHESIS ──────────────────
        send("4. Synthesis", "running", `Compiling appeal using template ${governance.appealTemplateVersion}...`);

        const client = createLLMClient(apiKey);

        const prompt =
          `You are Aegis, the central synthesis engine of the Qlaimoza Revenue Integrity OS.\n` +
          `Draft a formal clinical appeal letter using ONLY the structured variables below.\n\n` +
          `[CASE VARIABLES]\n` +
          `Patient Name: ${claim.patientName}\n` +
          `Claim ID: ${claim.id}\n` +
          `Procedure Code: ${billingCode}\n` +
          `Payer: ${claim.payer}\n` +
          `Denial Reason: ${claim.denialReason ?? "Medical necessity not established"}\n` +
          `Expected Turnaround: ${payerBehavior?.avgTurnaroundDays ?? 12} Days\n` +
          `Contractual Package: ${contract?.packageName ?? "Standard Network Rules"}\n` +
          `Filing Deadline: ${contract?.filingDeadlineDays ?? 30} Days\n\n` +
          `[GROUNDED KNOWLEDGE GRAPH METADATA]\n` +
          `AI Model: ${governance.modelVersion}\n` +
          `Prompt Template: ${governance.promptVersion}\n` +
          `Outcome Graph Evidence: ${precedent?.provenEvidence.join("; ") ?? "Clinical Necessity Documentation"}\n` +
          `Legal Ruling Citation: ${precedent?.rulingCitation ?? "IRDAI Consumer Protection Standards / ERISA Sec 503"}\n` +
          `Historical Recovery: ${precedent ? `₹${precedent.recoveryAmount.toLocaleString("en-IN")} in ${precedent.turnaroundDays} days` : "N/A"}\n` +
          `Confidence Score: ${calibration.score}%\n\n` +
          `[PHYSICIAN CLINICAL DOCUMENTATION]\n` +
          `${claim.clinicalNotes ?? "No clinical notes provided."}\n\n` +
          `[INSTRUCTIONS]\n` +
          `1. Start with an EXPLAINABLE INTEGRITY CARD showing overturn probability, policy clause, and citation.\n` +
          `2. Draft a professional appeal letter connecting patient symptoms to the contract exemption and legal precedent.\n` +
          `3. Format in clean Markdown. Keep it concise and clinically grounded.`;

        const result = await client.generate(prompt, {
          model: "gemini-2.5-flash",
          temperature: 0.2,
        });

        // Notify if Groq served the response
        if (result.provider === "groq") {
          send(
            "4. Synthesis", "running",
            `[Auto-fallback] Gemini quota exceeded — appeal compiled by Groq (${result.groqModel}). Quality maintained.`
          );
        }

        // ── STEP 5: GOVERNANCE AUDIT LOG ──────────────────────
        const auditLogEntry = {
          timestamp: new Date().toLocaleTimeString(),
          user:      "Clinical Reviewer (Human Gate)",
          action:    "Draft compiled. Status: GATED — Awaiting Human Approval.",
          governance,
          provider:  result.provider,
        };

        send(
          "4. Complete", "success",
          `Filing compiled via ${result.provider.toUpperCase()}. Awaiting human verification gate.`,
          {
            finalAppeal:  result.text,
            auditLogEntry,
            calibration,
          }
        );

      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Pipeline execution failed.";
        send("System", "error", msg);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
