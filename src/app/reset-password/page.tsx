import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ResetPasswordScreen } from "@/features/auth/reset-password-screen";
import { isRecentRecovery } from "@/features/auth/recovery-session";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();

  return (
    <ResetPasswordScreen
      validSession={!error && isRecentRecovery(data?.claims.amr) && !params.error}
    />
  );
}
