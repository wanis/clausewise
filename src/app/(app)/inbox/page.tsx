import Link from "next/link";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { canDecide, listApprovalsFor } from "@/server/security/scope";
import { getCurrentUser } from "@/server/session";
import { schema, withOrg } from "@/server/db";
import { decideApproval } from "./actions";

/**
 * Approval inbox: items the agent has triaged and paused on. The approver sees
 * the item, the evidence and the proposed action, and decides. Nothing happens
 * until they do.
 */
type Item = Awaited<ReturnType<typeof listApprovalsFor>>[number];
type Proposal = { tool: string; args: Record<string, string>; rationale: string };

const TOOL_LABEL: Record<string, string> = {
  route_to_approver: "Route to approver",
  create_task: "Create task",
  notify_webhook: "Notify channel",
};

async function Inbox() {
  const user = await getCurrentUser();
  const items = await listApprovalsFor(user);
  // Names for the ids the agent put into its proposals (display only).
  const people = new Map(
    (await withOrg(user.orgId, (tx) => tx.select({ id: schema.users.id, name: schema.users.name }).from(schema.users))).map((u) => [u.id, u.name]),
  );

  const proposing = items.filter((x) => x.a.status === "pending" && !x.a.proposedAction);
  const waiting = items.filter((x) => x.a.status === "pending" && x.a.proposedAction);
  const closed = items.filter((x) => x.a.status !== "pending").slice(0, 20);

  return (
    <>
      <AutoRefresh active={proposing.length > 0} everyMs={2500} />
      <p className="mb-6 text-sm text-zinc-500">
        {user.name} · {user.role} · {waiting.length} waiting for a decision
        {!["approver", "admin"].includes(user.role) && " · you can see these items; approvers decide"}
      </p>

      {proposing.length > 0 && <p className="mb-4 text-sm text-zinc-500">The agent is triaging {proposing.length} new item(s)…</p>}

      <div className="space-y-3">
        {waiting.length === 0 && <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500">Nothing waiting.</p>}
        {waiting.map((x) => (
          <Card key={x.a.id} x={x} people={people} decide={canDecide(user, x.a)} mine={x.a.approverId === user.id} />
        ))}
      </div>

      {closed.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-zinc-500">Recently closed</h2>
          <ul className="space-y-1 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
            {closed.map((x) => {
              const r = (x.a.result ?? {}) as Record<string, unknown>;
              return (
                <li key={x.a.id} className="flex flex-wrap gap-x-2">
                  <span className="font-medium">{x.a.title}</span>
                  <span className="text-zinc-500">· {x.a.status}</span>
                  {x.a.decision && <span className="text-zinc-500">· decision: {x.a.decision} by {people.get(x.a.decidedBy ?? "") ?? "?"}</span>}
                  {r.error ? <span className="text-red-700">· {String(r.error)}</span> : null}
                  {r.taskId ? <span className="text-zinc-500">· task “{String(r.title)}” due {String(r.dueDate)}</span> : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

function Card({ x, people, decide, mine }: { x: Item; people: Map<string, string>; decide: boolean; mine: boolean }) {
  const p = x.a.proposedAction as Proposal;
  const act = decideApproval.bind(null, x.a.id);
  const argLabel = (k: string, v: string) => (k.toLowerCase().includes("userid") ? `${people.get(v) ?? v}` : v);
  return (
    <article className={`rounded-lg border bg-white p-4 text-sm ${mine ? "border-violet-300" : "border-zinc-200"}`}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        {x.a.severity && <span className="text-xs font-semibold uppercase text-zinc-500">{x.a.severity}</span>}
        <span className="font-semibold">{x.a.title}</span>
        {x.a.escalatedAt && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">escalated: no decision in time</span>}
        {mine && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-800">routed to you</span>}
        {x.a.revisions > 0 && <span className="text-xs text-zinc-500">revision {x.a.revisions}</span>}
      </div>
      <p className="mb-3 text-xs text-zinc-500">
        <Link href={`/matters/${x.a.matterId}/documents/${x.a.documentId}/terms`} className="hover:underline">
          {x.documentTitle}
        </Link>{" "}
        · {x.matterName} · {x.a.subjectType === "finding" ? "playbook finding" : "unverified key term"}
      </p>

      <div className="rounded-md bg-zinc-50 p-3">
        <div className="text-xs font-semibold text-zinc-500">Agent proposes: {TOOL_LABEL[p.tool] ?? p.tool}</div>
        <ul className="mt-1 space-y-0.5">
          {Object.entries(p.args).map(([k, v]) => (
            <li key={k}>
              <span className="text-zinc-500">{k}:</span> {argLabel(k, String(v))}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-zinc-600">Why: {p.rationale}</p>
      </div>

      {decide ? (
        <form action={act} className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button name="decision" value="approve" className="rounded-md bg-emerald-700 px-3 py-1 text-xs text-white">Approve</button>
            <button name="decision" value="reject" className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs">Reject</button>
            <input name="comment" placeholder="Comment, or feedback for the agent" className="min-w-56 flex-1 rounded-md border border-zinc-300 px-2 py-1 text-xs" />
            <button name="decision" value="revise" className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs">Ask agent to revise</button>
          </div>
          <details>
            <summary className="cursor-pointer text-xs text-zinc-600">Edit the action before approving…</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {Object.entries(p.args).map(([k, v]) => (
                <label key={k} className="text-xs text-zinc-500">
                  {k}
                  <input name={`arg_${k}`} defaultValue={String(v)} className="mt-0.5 w-full rounded-md border border-zinc-300 px-2 py-1 text-xs text-zinc-900" />
                </label>
              ))}
            </div>
            <button name="decision" value="edit" className="mt-2 rounded-md bg-zinc-900 px-3 py-1 text-xs text-white">Approve edited action</button>
          </details>
        </form>
      ) : (
        <p className="mt-3 text-xs text-zinc-500">Waiting for an approver.</p>
      )}
    </article>
  );
}

export default function InboxPage() {
  return (
    <section>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Approval inbox</h1>
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading…</p>}>
        <Inbox />
      </Suspense>
    </section>
  );
}
