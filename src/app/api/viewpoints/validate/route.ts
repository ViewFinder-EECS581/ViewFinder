/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/app/api/viewpoints/validate/route.ts
 * Description: Checks a viewpoint submission without storing anything. It runs the shared validation, then checks for a duplicate, so the form can warn before media is uploaded.
 * Inputs: JSON request body with viewpoint fields, parsed as unknown and validated by validateViewpointRequest.
 * Outputs: Returns the validation result body with its status (200 or 422), or 409 with the duplicate match. Returns 400 for non-JSON bodies.
 * Author: Alice Mungamuri
 * Collaborators: Heidi Schieb
 * Other sources: Claude Code (AI assistant), Supabase documentation
 * Creation date: 2026-11-22
 */

import { validateViewpointRequest } from "@/lib/validation/viewpoint";
import {
  DUPLICATE_MESSAGE,
  findExistingViewpoint,
} from "@/features/upload/find-existing-viewpoint";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Checks only: nothing is stored here. Runs before any media is uploaded.
// Block: POST validates viewpoint input without storing anything, and returns 409 for a duplicate.
export async function POST(request: Request) {
  // Holds the parsed body; it stays unknown until validation runs.
  let body: unknown;
  try {
    // Reads the raw request body as JSON; a parse failure jumps to the catch below.
    body = await request.json();
  } catch {
    // Returns 400 when the body is not valid JSON, before any validation runs.
    return Response.json(
      { error: "The request must be JSON." },
      { status: 400 },
    );
  }

  // Runs the shared request validation, which returns a status and a response body.
  const result = validateViewpointRequest(body);
  // Checks for duplicates only when validation passed, which avoids a database lookup for bad input.
  if (result.status === 200) {
    try {
      // Block: Runs the duplicate lookup with a fresh Supabase client and the validated viewpoint fields.
      const duplicate = await findExistingViewpoint(
        // Creates a Supabase client for the lookup.
        await createSupabaseServerClient(),
        result.body.viewpoint,
      );
      // Checks whether the lookup found an existing viewpoint.
      if (duplicate) {
        // Returns 409 with the duplicate message and the matching viewpoint.
        return Response.json({ error: DUPLICATE_MESSAGE, duplicate }, { status: 409 });
      }
    } catch (error) {
      // Saving checks again, so a failed lookup here does not block the form.
      // Logs a failed duplicate lookup and lets the form continue, since the save repeats the check.
      console.error("Could not check for a duplicate viewpoint:", error);
    }
  }
  // Returns the validation result body and its status, which is 200 or 422.
  return Response.json(result.body, { status: result.status });
}