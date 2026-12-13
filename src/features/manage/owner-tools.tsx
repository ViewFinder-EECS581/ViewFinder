"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { SubmittedViewpoint } from "@/lib/viewpoint-store";
import { categoryGroups } from "@/lib/categories";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/features/upload/rich-text-editor";

export function OwnerTools({ viewpoint }: { viewpoint: SubmittedViewpoint }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [description, setDescription] = useState(viewpoint.description);
  const [categories, setCategories] = useState<string[]>(viewpoint.categories ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/viewpoints/${encodeURIComponent(viewpoint.id)}`;

  async function send(method: "PATCH" | "DELETE", body?: object) {
    setBusy(true);
    setError("");
    const response = await fetch(url, { method, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (response?.ok) return true;
    const result = (await response?.json().catch(() => null)) as { error?: string; fieldErrors?: object } | null;
    setError(
      [result?.error, ...Object.values(result?.fieldErrors ?? {})].filter(Boolean).join(" ") ||
        "Something went wrong. Try again.",
    );
    return false;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await send("PATCH", { title: form.get("title"), area: form.get("area"), description, categories })) {
      window.location.reload();
    }
  }

  async function remove() {
    if (window.confirm(`Delete "${viewpoint.name}" and all of its photos? This can't be undone.`) && (await send("DELETE"))) {
      router.push("/map");
    }
  }

  return (
    <section className="manage-panel" aria-label="Manage your viewpoint">
      <div className="manage-actions">
        <button className="review-submit" disabled={busy} onClick={() => setEditing(!editing)} type="button">
          {editing ? "Cancel editing" : "Edit viewpoint"}
        </button>
        <button className="manage-danger" disabled={busy} onClick={remove} type="button">
          Delete viewpoint
        </button>
      </div>
      {editing && (
        <form className="review-form" onSubmit={save}>
          <label className="field">
            <span>Title</span>
            <Input name="title" defaultValue={viewpoint.name} maxLength={80} required />
          </label>
          <label className="field">
            <span>Area</span>
            <Input name="area" defaultValue={viewpoint.area} maxLength={100} required />
          </label>
          <div className="field">
            <span>Description</span>
            <RichTextEditor value={description} onChange={setDescription} />
          </div>
          <div className="category-groups" aria-label="Viewpoint categories">
            {categoryGroups.map((group) => (
              <fieldset className="lighting-astronomy-fields" key={group.value}>
                <legend>{group.label}</legend>
                <div className="lighting-astronomy-options">
                  {group.categories.map(({ value, label }) => (
                    <label key={value}>
                      <input
                        checked={categories.includes(value)}
                        onChange={() =>
                          setCategories((current) =>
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
          <button className="review-submit" disabled={busy} type="submit">
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
      )}
      {error && <p className="review-error" role="alert">{error}</p>}
    </section>
  );
}
