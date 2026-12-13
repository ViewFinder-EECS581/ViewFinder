import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LOGIN_PATH } from "@/lib/routes";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const isRecovery = searchParams.get("type") === "recovery";

  const errorDestination = isRecovery
    ? "/reset-password?error=invalid"
    : `${LOGIN_PATH}?authError=confirmation`;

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
    return NextResponse.redirect(
      new URL("/reset-password", origin),
    );
  }

  return NextResponse.redirect(new URL("/", origin));
}