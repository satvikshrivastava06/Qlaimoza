import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const tokensCookie = req.cookies.get("aegis_google_tokens");
  const emailCookie  = req.cookies.get("aegis_user_email");

  if (tokensCookie && emailCookie) {
    return NextResponse.json({
      authenticated: true,
      email: emailCookie.value,
    });
  }

  return NextResponse.json({ authenticated: false });
}
