/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/manage/owner-tools.tsx
 * Description: Owner only panel to edit or delete one viewpoint, sending changes to its API route.
 * Inputs: viewpoint prop (SubmittedViewpoint); title and area form fields; description and categories state.
 * Outputs: Sends PATCH or DELETE requests; reloads the page after a save, navigates home after a delete, shows errors.
 * Author: Aiman Boullaouz
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation
 * Creation date: 2026-12-13
 */

"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { SubmittedViewpoint } from "@/lib/viewpoint-store";
import { categoryGroups } from "@/lib/categories";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/features/upload/rich-text-editor";

// Block: owner only panel to edit or delete one viewpoint through its API route
export function OwnerTools({ viewpoint }: { viewpoint: SubmittedViewpoint }) {
  // Router used to leave the page once the viewpoint is deleted
  const router = useRouter();
  // Whether the edit form is currently open
  const [editing, setEditing] = useState(false);
  // Starts with the saved description so the rich text editor shows current content
  const [description, setDescription] = useState(viewpoint.description);
  // Starts with the saved categories, or an empty list for records that have none
  const [categories, setCategories] = useState<string[]>(viewpoint.categories ?? []);
  // True while a request is in flight, which disables the buttons
  const [busy, setBusy] = useState(false);
  // Error text from the most recent failed request
  const [error, setError] = useState("");
  // Endpoint for this viewpoint, with the id URL encoded
  const url = `/api/viewpoints/${encodeURIComponent(viewpoint.id)}`;

  // Block: sends a PATCH or DELETE and returns true on success, or sets the error message
  async function send(method: "PATCH" | "DELETE", body?: object) {
    // Mark the request as in flight before sending
    setBusy(true);
    // Clear the previous error before the new attempt
    setError("");
    // JSON.stringify of undefined gives no body, so a DELETE sends no body
    const response = await fetch(url, { method, body: JSON.stringify(body) }).catch(() => null);
    // Clear the busy flag as soon as the response or failure arrives
    setBusy(false);
    // Success path; the caller decides what happens next
    if (response?.ok) return true;
    // Read the error body if the server sent one; a parse failure counts as no body
    const result = (await response?.json().catch(() => null)) as { error?: string; fieldErrors?: object } | null;
    // Build the message from the top level error and any per field errors
    setError(
      // Join the top level error with the field errors and drop any empty entries
      [result?.error, ...Object.values(result?.fieldErrors ?? {})].filter(Boolean).join(" ") ||
        // Generic message used when the server sent nothing useful
        "Something went wrong. Try again.",
    );
    // Signals failure so the caller does not reload or navigate away
    return false;
  }

  // Block: saves title, area, description and categories, then reloads the page on success
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Read the title and area from the form data; description and categories come from state
    const form = new FormData(event.currentTarget);
    // Send the edited fields; the server validates them and returns field errors if needed
    if (await send("PATCH", { title: form.get("title"), area: form.get("area"), description, categories })) {
      // Reload so the server rendered page shows the saved values
      window.location.reload();
    }
  }

  // Block: confirms the deletion, then navigates home once the server confirms it
  async function remove() {
    // Only delete after the user confirms, then leave the page on success
    if (window.confirm(`Delete "${viewpoint.name}" and all of its photos? This can't be undone.`) && (await send("DELETE"))) {
      // Navigate home once the delete has succeeded
      router.push("/");
    }
  }

  // Block: JSX with the action buttons and the optional edit form
  return (
    <section className="manage-panel" aria-label="Manage your viewpoint">
      {/* Edit and delete buttons, both disabled while a request runs */}
      <div className="manage-actions">
        {/* Toggles the edit form and changes its label to match */}
        <button className="review-submit" disabled={busy} onClick={() => setEditing(!editing)} type="button">
          {editing ? "Cancel editing" : "Edit viewpoint"}
        </button>
        {/* Delete button calls the remove handler, which asks for confirmation first */}
        <button className="manage-danger" disabled={busy} onClick={remove} type="button">
          Delete viewpoint
        </button>
      </div>
      {/* Edit form only renders while editing is open */}
      {editing && (
        <form className="review-form" onSubmit={save}>
          <label className="field">
            <span>Title</span>
            {/* Title input prefilled with the saved name and capped at 80 characters */}
            <Input name="title" defaultValue={viewpoint.name} maxLength={80} required />
          </label>
          <label className="field">
            <span>Area</span>
            {/* Area input prefilled with the saved area, also capped at 80 characters */}
            <Input name="area" defaultValue={viewpoint.area} maxLength={80} required />
          </label>
          <div className="field">
            <span>Description</span>
            {/* Rich text editor bound to the description state */}
            <RichTextEditor value={description} onChange={setDescription} />
          </div>
          {/* Block: category checkboxes grouped by category group and bound to the selected list */}
          <div className="category-groups" aria-label="Viewpoint categories">
            {categoryGroups.map((group) => (
              // Each category group becomes a fieldset with its own legend
              <fieldset className="lighting-astronomy-fields" key={group.value}>
                <legend>{group.label}</legend>
                <div className="lighting-astronomy-options">
                  {group.categories.map(({ value, label }) => (
                    <label key={value}>
                      <input
                        // Checkbox shows whether this category is already selected
                        checked={categories.includes(value)}
                        onChange={() =>
                          setCategories((current) =>
                            // Removes the value when already selected, otherwise appends it to the end
                            current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
                          )
                        }
                        type="checkbox"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          {/* Save button disabled while busy, label shows progress */}
          <button className="review-submit" disabled={busy} type="submit">
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
      )}
      {/* Error from the last failed request, announced immediately */}
      {error && <p className="review-error" role="alert">{error}</p>}
    </section>
  );
}
