import Link from "next/link";

export function DuplicateNotice({ viewpoint }: { viewpoint: { id: string; name: string } }) {
  return (
    <p className="form-error" role="alert">
      This viewpoint already exists.{" "}
      <Link className="underline" href={`/viewpoints/${encodeURIComponent(viewpoint.id)}`}>
        View {viewpoint.name}
      </Link>
    </p>
  );
}