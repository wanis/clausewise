import Link from "next/link";
import type { DocumentProfile, Span } from "@/server/profile/types";

/** M11: what the app knows about a document before anyone asks a question. Every copied string links to its place in the text. */
export function DocumentProfileCard({ profile, matterId, documentId }: { profile: DocumentProfile; matterId: string; documentId: string }) {
  const at = (s: Span, label: string) => (
    <Link href={`/matters/${matterId}/documents/${documentId}/view?start=${s.charStart}&end=${s.charEnd}`} className="underline decoration-zinc-300 hover:decoration-zinc-900">
      {label}
    </Link>
  );
  return (
    <div className="mb-6 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Profile</h2>
      <p className="font-medium">{profile.documentType ? at(profile.documentType, profile.documentType.text) : "(type not stated)"}</p>
      {profile.subject && <p className="mt-1 text-zinc-700">{profile.subject.summary} <span className="text-xs">({at(profile.subject.support, "source")})</span></p>}

      {profile.kind !== "regulation" && (
        <table className="mt-3 w-full text-left text-xs">
          <thead className="text-zinc-500">
            <tr><th className="py-1 pr-3 font-normal">Party</th><th className="pr-3 font-normal">Defined as</th><th className="pr-3 font-normal">Side</th><th className="font-normal">Also called</th></tr>
          </thead>
          <tbody>
            {profile.parties.map((p) => (
              <tr key={p.name.charStart} className="border-t border-zinc-100 align-top">
                <td className="py-1 pr-3">{at(p.name, p.name.text)}{p.address && <div className="text-zinc-500">{p.address.text}</div>}</td>
                <td className="pr-3">{p.definedAs ? `"${p.definedAs.text}"` : "–"}</td>
                <td className="pr-3">{p.side ?? "unclear"} <span className="text-zinc-400">{p.sideP != null ? p.sideP.toFixed(2) : ""}</span></td>
                <td className="text-zinc-600">{p.aliases.join(", ") || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {profile.kind !== "regulation" && profile.missingParts.length > 0 && (
        <p className="mt-3 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
          Referred to but not in this document: {profile.missingParts.map((m) => `${m.label} (in ${m.referencedIn})`).join("; ")}
        </p>
      )}
      {profile.kind === "regulation" && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-zinc-600">{profile.roles.length} actors defined (organisations and persons the rules can apply to)</summary>
          <ul className="mt-1 columns-2 text-zinc-700">
            {profile.roles.map((r) => <li key={r.ref}>{at(r.definition, r.term)} <span className="text-zinc-400">{r.ref}</span></li>)}
          </ul>
        </details>
      )}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-zinc-600">
          Outline: {profile.outline.length} parts{!profile.structured && " (the parser found little structure; don't rely on it)"}
        </summary>
        <ol className="mt-1 columns-2 text-zinc-700">{profile.outline.map((o) => <li key={o.chunkId}>{o.heading}</li>)}</ol>
      </details>
    </div>
  );
}
