import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { actionType, documentText, metadata } = await req.json();

    // ── Priority 1: Check for user's personal OAuth session cookie ──
    const userTokensCookie = req.cookies.get("aegis_google_tokens");
    let auth: any = null;

    if (userTokensCookie) {
      try {
        const tokens = JSON.parse(userTokensCookie.value);
        const oauth2Client = new google.auth.OAuth2(
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_CLIENT_SECRET
        );
        oauth2Client.setCredentials(tokens);
        auth = oauth2Client;
      } catch {
        // Cookie parse failed — fall through to service account
      }
    }

    // ── Priority 2: Fall back to Service Account credentials ──
    if (!auth) {
      const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
      const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
      if (clientEmail && privateKey) {
        auth = new google.auth.JWT({
          email: clientEmail,
          key: privateKey,
          scopes: [
            "https://www.googleapis.com/auth/drive.file",
            "https://www.googleapis.com/auth/gmail.send",
            "https://www.googleapis.com/auth/documents",
          ],
        });
      }
    }

    // ── Priority 3: Simulator / sandbox mode (zero-config fallback) ──
    if (!auth) {
      await new Promise((r) => setTimeout(r, 1200));
      return NextResponse.json({
        success: true,
        isSimulated: true,
        message: `[SANDBOX] Natively simulated ${actionType}. Configure GOOGLE_CLIENT_ID on Vercel to activate live writes.`,
        data: {
          destinationUrl: "https://workspace.google.com",
          resourceId: `MOCK-${actionType.toUpperCase()}-${Math.random()
            .toString(36)
            .substring(7)
            .toUpperCase()}`,
        },
      });
    }

    // ══════════════════════════════════════════════════════════════
    // ACTION 1: CREATE GOOGLE DOCUMENT
    // ══════════════════════════════════════════════════════════════
    if (actionType === "docs") {
      const docs = google.docs({ version: "v1", auth });

      const doc = await docs.documents.create({
        requestBody: {
          title: `Aegis Appeal - ${metadata?.claimId || "Claim"}`,
        },
      });

      const documentId = doc.data.documentId;
      if (!documentId) throw new Error("Google Docs creation failed.");

      await docs.documents.batchUpdate({
        documentId,
        requestBody: {
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: documentText || "",
              },
            },
          ],
        },
      });

      return NextResponse.json({
        success: true,
        message: "Google Document compiled successfully.",
        data: {
          destinationUrl: `https://docs.google.com/document/d/${documentId}/edit`,
        },
      });
    }

    // ══════════════════════════════════════════════════════════════
    // ACTION 2: UPLOAD TO GOOGLE DRIVE
    // ══════════════════════════════════════════════════════════════
    if (actionType === "drive") {
      const drive = google.drive({ version: "v3", auth });

      const file = await drive.files.create({
        requestBody: {
          name: `Qlaimoza_Appeal_${metadata?.claimId || "Claim"}.txt`,
          mimeType: "text/plain",
        },
        media: {
          mimeType: "text/plain",
          body: documentText || "",
        },
        fields: "id, webViewLink",
      });

      return NextResponse.json({
        success: true,
        message: "Document uploaded to Google Drive.",
        data: { destinationUrl: file.data.webViewLink },
      });
    }

    // ══════════════════════════════════════════════════════════════
    // ACTION 3: TRANSMIT VIA GMAIL
    // ══════════════════════════════════════════════════════════════
    if (actionType === "gmail") {
      const gmail = google.gmail({ version: "v1", auth });

      const emailSubject = `URGENT APPEAL: Claim Ref ${metadata?.claimId} - Patient ${metadata?.patientName}`;
      const emailBody = `Please find the attached formal appeal transmittal below.\n\n${documentText || ""}`;

      const rawMessage = [
        `To: claims@insurer-portal.com`,
        `Subject: ${emailSubject}`,
        `Content-Type: text/plain; charset="UTF-8"`,
        `MIME-Version: 1.0`,
        ``,
        emailBody,
      ].join("\n");

      const encodedMessage = Buffer.from(rawMessage)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

      await gmail.users.messages.send({
        userId: "me",
        requestBody: { raw: encodedMessage },
      });

      return NextResponse.json({
        success: true,
        message: "Appeal transmittal dispatched via Gmail secure relays.",
      });
    }

    return NextResponse.json(
      { success: false, error: "Invalid action type." },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
