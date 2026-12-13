import { validateViewpointRequest } from "@/lib/validation/viewpoint";
import {
  DUPLICATE_MESSAGE,
  findExistingViewpoint,
} from "@/features/upload/find-existing-viewpoint";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Checks only: nothing is stored here. Runs before any media is uploaded.
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "The request must be JSON." },
      { status: 400 },
    );
  }

  const result = validateViewpointRequest(body);
  if (result.status === 200) {
    try {
      const duplicate = await findExistingViewpoint(
        await createSupabaseServerClient(),
        result.body.viewpoint,
      );
      if (duplicate) {
        return Response.json({ error: DUPLICATE_MESSAGE, duplicate }, { status: 409 });
      }
    } catch (error) {
      // Saving checks again, so a failed lookup here does not block the form.
      console.error("Could not check for a duplicate viewpoint:", error);
    }
  }
  return Response.json(result.body, { status: result.status });
}