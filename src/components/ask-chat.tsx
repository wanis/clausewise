"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { AskDataParts, AskSource, AskUIMessage } from "@/server/answer/types";
import type { VerifiedCitation } from "@/server/answer/verify-citations";

type Props = { matterId: string; documents: { id: string; title: string }[] };

const NOT_FOUND = "NOT_FOUND";

export function AskChat({ matterId, documents }: Props) {
  const [documentId, setDocumentId] = useState("");
  const [transport] = useState(() => new DefaultChatTransport<AskUIMessage>({ api: "/api/chat", body: { matterId } }));
  const { messages, sendMessage, status, error } = useChat<AskUIMessage>({ transport });
  const [input, setInput] = useState("");
  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="space-y-4">
      <div className="space-y-4">
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="ml-auto max-w-[80%] rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white">
              {m.parts.map((p, i) => (p.type === "text" ? <span key={i}>{p.text}</span> : null))}
            </div>
          ) : (
            <AssistantMessage key={m.id} message={m} matterId={matterId} />
          ),
        )}
        {error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">Error: {error.message}</p>}
      </div>

      <form
        className="sticky bottom-0 flex flex-wrap gap-2 rounded-lg border border-zinc-200 bg-white p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || busy) return;
          // Scope travels with each question, so switching it mid-conversation is explicit.
          sendMessage({ text: input.trim() }, { body: { documentId: documentId || null } });
          setInput("");
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about these documents…"
          aria-label="Question"
          className="min-w-64 flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm"
        />
        <select
          value={documentId}
          onChange={(e) => setDocumentId(e.target.value)}
          aria-label="Scope"
          className="max-w-56 rounded-md border border-zinc-300 bg-white px-2 text-sm"
        >
          <option value="">Whole matter</option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
        <button disabled={busy} className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50">
          {busy ? "Answering…" : "Ask"}
        </button>
      </form>
    </div>
  );
}

function dataOf<K extends keyof AskDataParts>(m: AskUIMessage, kind: K): AskDataParts[K] | undefined {
  const part = m.parts.find((p) => p.type === `data-${kind}`) as { data: AskDataParts[K] } | undefined;
  return part?.data;
}

function AssistantMessage({ message, matterId }: { message: AskUIMessage; matterId: string }) {
  const retrieval = dataOf(message, "retrieval");
  const cites = dataOf(message, "citations");
  // After verification the server may send the final text (citation guard removed graph markers).
  const text = cites?.answer ?? message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
  const sources = retrieval?.sources ?? [];
  // A marker can have several quotes; it counts as supported if one verifies (same rule as the verdict).
  const byN = new Map<number, VerifiedCitation>();
  for (const c of cites?.items ?? []) {
    const prev = byN.get(c.n);
    if (!prev || (!prev.verified && c.verified)) byN.set(c.n, c);
  }
  const href = (n: number) => citationHref(matterId, sources[n - 1], byN.get(n));

  const notFound = text.trim().startsWith(NOT_FOUND) || cites?.verdict === "not_found";
  const unsupported = cites?.verdict === "unsupported";

  return (
    <div className="max-w-[90%] space-y-2 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
      {retrieval?.status === "searching" && <p className="text-zinc-400">Searching the documents…</p>}
      {retrieval?.status === "done" && (
        <p className="text-xs text-zinc-500">
          {retrieval.rewritten && <>Searched for “{retrieval.question}” · </>}
          {sources.length} sources
          {retrieval.reranker && ` · re-ranked by ${retrieval.reranker}`}
          {retrieval.topRelevance != null && ` · best match ${retrieval.topRelevance.toFixed(2)}`}
          {retrieval.cached ? " · from cache (same question, same documents)" : retrieval.timings && ` · ${retrieval.timings.embedMs + retrieval.timings.sqlMs + retrieval.timings.rerankMs} ms`}
        </p>
      )}
      {retrieval?.status === "done" && retrieval.analysis && (retrieval.analysis.subject || retrieval.analysis.searchedFor) && (
        <p className="text-xs text-zinc-500">
          {retrieval.analysis.subject && <>About {retrieval.analysis.subject}{retrieval.analysis.subjectAs.length > 0 && <> (“the {retrieval.analysis.subjectAs.join("” / “the ")}”)</>}</>}
          {retrieval.analysis.type && <> · {retrieval.analysis.type.replace(/_/g, " ")}</>}
          {retrieval.analysis.searchedFor && <> · searched as “{retrieval.analysis.searchedFor}”</>}
        </p>
      )}

      {notFound ? (
        <p className="font-medium">I couldn&apos;t find this in the documents.</p>
      ) : unsupported ? (
        <>
          <p className="rounded-md bg-red-50 p-2 font-medium text-red-800">
            I couldn&apos;t find support for an answer in the documents.
          </p>
          <details className="text-xs text-zinc-500">
            <summary>Show the unverified draft</summary>
            <p className="mt-1 whitespace-pre-wrap">{text}</p>
          </details>
        </>
      ) : (
        <>
          {retrieval?.needsReview && (
            <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
              The sources only partly match this question. Please check the cited passages.
            </p>
          )}
          <p className="whitespace-pre-wrap leading-relaxed">{withMarkers(text, href, byN, (n) => signal({ kind: "answer.citation_clicked", citation: n, verified: !!byN.get(n)?.verified }))}</p>
          {cites?.status === "checking" && <p className="text-xs text-zinc-400">Checking citations…</p>}
          {cites?.verdict === "partially_verified" && (
            <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
              Partially verified: citations marked in red could not be found in their source.
            </p>
          )}
          {cites?.verdict === "verified" && <p className="text-xs text-emerald-700">All citations verified against the source text.</p>}
          {cites?.verdict === "verified_absent" && cites.absence && (
            <p className="text-xs text-emerald-700">
              Checked every clause with Jev: {cites.absence.map((d) => `${d.checked} of ${d.checked} in ${d.title}, best match ${d.maxRelevance.toFixed(2)}`).join("; ")}.
              {" "}This says what the document contains, not what the law requires.
            </p>
          )}
          {cites?.status === "done" && <Feedback question={retrieval?.question ?? ""} verdict={cites.verdict ?? ""} />}
        </>
      )}

      {!notFound && sources.length > 0 && cites?.status === "done" && (
        <details className="text-xs" open={!unsupported && cites?.verdict !== "verified_absent"}>
          <summary className="cursor-pointer text-zinc-500">Sources</summary>
          <ol className="mt-2 space-y-1">
            {sources.map((s) => {
              const c = byN.get(s.n);
              return (
                <li key={s.n} className="flex gap-2">
                  <span className="font-mono">[{s.n}]</span>
                  <Link href={href(s.n)} className="hover:underline" onClick={() => signal({ kind: "answer.citation_clicked", citation: s.n, verified: !!byN.get(s.n)?.verified })}>
                    {s.documentTitle}{s.note ? "" : ` · ${s.sectionPath ?? "no section"}`}
                    {s.page ? ` · p.${s.page}` : ""}
                  </Link>
                  {s.relevance != null && <span className="text-zinc-400">{s.relevance.toFixed(2)}</span>}
                  {c && (
                    <span className={c.verified ? "text-emerald-700" : "text-red-700"}>
                      {c.verified ? `cited, ${c.method} quote` : "cited, quote not found"}
                    </span>
                  )}
                  {s.note && <span className="block whitespace-pre-wrap text-zinc-600">{s.note}</span>}
                </li>
              );
            })}
          </ol>
        </details>
      )}
    </div>
  );
}

function citationHref(matterId: string, source: AskSource | undefined, c: VerifiedCitation | undefined): string {
  if (!source || !source.documentId) return "#"; // a calculation source has no document
  const base = `/matters/${matterId}/documents/${source.documentId}/view`;
  return c?.verified && c.charStart != null && c.charEnd != null ? `${base}?start=${c.charStart}&end=${c.charEnd}` : base;
}

/** "... within four (4) hours.[1]" -> text with clickable superscript markers. */
/** Fire-and-forget online signal (D5): stored in the audit log, aggregated on /evals. */
function signal(body: Record<string, unknown>) {
  void fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true });
}

function Feedback({ question, verdict }: { question: string; verdict: string }) {
  const [sent, setSent] = useState<"up" | "down" | null>(null);
  if (sent) return <p className="text-xs text-zinc-400">Thanks for the feedback.</p>;
  const send = (value: "up" | "down") => {
    signal({ kind: "answer.feedback", value, question, verdict });
    setSent(value);
  };
  return (
    <p className="flex items-center gap-2 text-xs text-zinc-500">
      Was this useful?
      <button type="button" onClick={() => send("up")} aria-label="Useful" className="rounded border border-zinc-200 px-1.5 hover:bg-zinc-50">👍</button>
      <button type="button" onClick={() => send("down")} aria-label="Not useful" className="rounded border border-zinc-200 px-1.5 hover:bg-zinc-50">👎</button>
    </p>
  );
}

function withMarkers(text: string, href: (n: number) => string, byN: Map<number, VerifiedCitation>, onClick: (n: number) => void): ReactNode[] {
  return text.split(/(\[\d{1,2}\])/g).map((part, i) => {
    const m = part.match(/^\[(\d{1,2})\]$/);
    if (!m) return part;
    const n = Number(m[1]);
    const c = byN.get(n);
    const tone = !c ? "text-zinc-500" : c.verified ? "text-emerald-700" : "text-red-700 line-through";
    return (
      <Link key={i} href={href(n)} onClick={() => onClick(n)} className={`align-super text-[0.7em] font-semibold ${tone} hover:underline`}>
        [{n}]
      </Link>
    );
  });
}
