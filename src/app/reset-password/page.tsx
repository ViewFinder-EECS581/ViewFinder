import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ResetPasswordScreen } from "@/features/auth/reset-password-screen";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const recovery = (await cookies()).get("vf_recovery")?.value === "1";

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  return (
    <ResetPasswordScreen
      validSession={recovery && Boolean(user) && !error && !params.error}
    />
  );
}
