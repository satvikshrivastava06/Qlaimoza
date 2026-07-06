import { NextRequest } from "next/server";
import { createLLMClient } from "@/lib/llm-client";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: object) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));

      try {
        const body = await req.json() as {
          apiKey: string;
          procedure: string;
          billingCode: string;
          denialReason: string;
          patientName: string;
          claimId: string;
          insurer: string;
          policyGuidelines: string;
          appealSummary: string;
        };

        const {
          apiKey, procedure, billingCode, denialReason,
          patientName, claimId, insurer,
          policyGuidelines, appealSummary,
        } = body;

        if (!apiKey) {
          send({ type: "error", message: "Missing Gemini API Key." });
          controller.close();
          return;
        }

        const client = createLLMClient(apiKey);

        send({ type: "status", message: "Simulating insurance company medical director arguments…" });

        const prompt = `You are QLAIMOZA, a Senior Medical Appeal Coach preparing a patient and physician for a Peer-to-Peer (P2P) phone negotiation call with an insurance company medical director.

CASE DETAILS:
- Patient: ${patientName}
- Claim ID: ${claimId}
- Insurer: ${insurer}
- Denied Procedure: ${procedure} (CPT ${billingCode})
- Denial Reason: ${denialReason}
- Policy Rules: ${policyGuidelines}
- Appeal Summary: ${appealSummary}

YOUR TASK: Generate a complete P2P Negotiation Cheat Sheet formatted as follows:

---
## P2P NEGOTIATION CHEAT SHEET
### Claim ${claimId} | ${procedure} | ${insurer}

---
### WHAT TO SAY WHEN THEY ANSWER
[Opening statement — 2 sentences, assertive, professional]

---
### COUNTER-ARGUMENT 1: [Title of likely objection]
**What the insurance Medical Director will say:**
"[Exact realistic quote they might use]"

**Your Rebuttal (read this verbatim):**
"[Specific, cited rebuttal referencing clinical evidence and statute]"

---
### COUNTER-ARGUMENT 2: [Title of likely objection]
**What the insurance Medical Director will say:**
"[Exact realistic quote]"

**Your Rebuttal (read this verbatim):**
"[Specific cited rebuttal]"

---
### COUNTER-ARGUMENT 3: [Title of likely objection]
**What the insurance Medical Director will say:**
"[Exact realistic quote]"

**Your Rebuttal (read this verbatim):**
"[Specific cited rebuttal]"

---
### CLOSING DEMAND (read if they still deny)
[2-sentence closing demand citing ERISA/state law, requesting the reviewer's NPI number and licensing board, and stating intent to file a complaint]

---
### KEY FACTS TO HAVE READY
- CPT Code: ${billingCode}
- Claim ID: ${claimId}
- Date of Denial: [date]
- Your appeal tracking number: [if available]
- Relevant statute: [cite the most powerful one from the case]
---

Be extremely specific, realistic, and aggressive on behalf of the patient. Every rebuttal must cite at least one real statute or peer-reviewed source.`;

        const result = await client.generate(prompt, {
          model: "gemini-2.5-flash",
          temperature: 0.3,
        });

        // Surface which provider served the request
        if (result.provider === "groq") {
          send({
            type: "status",
            message: `[Auto-fallback] Gemini quota exceeded — response served by Groq (${result.groqModel}).`,
          });
        }

        send({ type: "complete", cheatSheet: result.text });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unexpected error.";
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
