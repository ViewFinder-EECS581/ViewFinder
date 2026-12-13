import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const isRecovery = searchParams.get("type") === "recovery";

  const errorDestination = isRecovery
    ? "/reset-password?error=invalid"
    : "/?authError=confirmation";

  if (!code) {
    return NextResponse.redirect(
      new URL(errorDestination, origin),
    );
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(
      new URL(errorDestination, origin),
    );
  }

  if (isRecovery) {
    const response = NextResponse.redirect(
      new URL("/reset-password", origin),
    );
    response.cookies.set("vf_recovery", "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 900,
      path: "/reset-password",
    });
    return response;
  }

  return NextResponse.redirect(new URL("/map", origin));
}