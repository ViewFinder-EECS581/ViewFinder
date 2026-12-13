"use server";

import { cookies } from "next/headers";

export async function clearRecoveryCookie() {
  (await cookies()).delete({ name: "vf_recovery", path: "/reset-password" });
}
