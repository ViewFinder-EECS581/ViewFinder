/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/login/page.tsx
 * Description: Server page for the login route. It reads the authError query flag and passes it to the login screen.
 * Inputs: searchParams promise with an optional authError value.
 * Outputs: Renders LoginScreen, with confirmationError set only when authError is "confirmation".
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant)
 * Creation date: 2026-11-05
 */

import { LoginScreen } from "@/features/auth/login-screen";

// Block: Server page for the login route, which reads the authError query flag.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ authError?: string }>;
}) {
  // Awaits the search params promise, then reads authError from the result.
  const { authError } = await searchParams;
  // Passes true only when the callback reported a confirmation error, to show the matching message.
  return <LoginScreen confirmationError={authError === "confirmation"} />;
}
