/**
 * G  Answer cache (M9): the key must separate everything that changes the answer
 * or who may see it. Deterministic: no model calls (a fake cached value).
 */
import { eq } from "drizzle-orm";
import { adminDb, schema } from "../src/server/db";
import { cacheKey, getCachedAnswer, putCachedAnswer, type CachedAnswer } from "../src/server/answer/cache";
import { findUser } from "../src/server/security/scope";
import { SEED } from "../seed/ids";

type Check = (label: string, ok: boolean, detail?: string) => void;

export async function cacheChecks(check: Check, section: (t: string) => void) {
  section("G  Answer cache keys");
  const anna = (await findUser(SEED.users.anna))!;
  const jonas = (await findUser(SEED.users.jonas))!;
  const tom = (await findUser(SEED.users.tom))!;
  const M = SEED.matters;
  const [nimbus] = await adminDb.select().from(schema.documents).where(eq(schema.documents.title, "Nimbus Cloud Services Agreement"));
  const matter = { kind: "matter" as const, matterId: M.cloudVendor };
  const k = (q: string, scope: Parameters<typeof cacheKey>[2] = matter, rr: string | null = "jev", u = anna) => cacheKey(u, q, scope, rr);

  const base = await k("What is the liability cap?");
  check("same question, case/spacing/punctuation aside, same key", base === (await k("  what is the LIABILITY cap ")));
  check("a different question, a different key", base !== (await k("What is the liability cap for data breaches?")));
  check("another matter, a different key", base !== (await k("What is the liability cap?", { kind: "matter", matterId: M.falcon })));
  check("one document instead of the matter, a different key", base !== (await k("What is the liability cap?", { kind: "document", documentId: nimbus.id })));
  check("another re-ranker (pipeline version), a different key", base !== (await k("What is the liability cap?", matter, "cohere")));
  check("another user with access to the same matter, same key (walls are per matter)", base === (await k("What is the liability cap?", matter, "jev", jonas)));

  // A new document version changes the key: simulate a re-ingest by moving ingest_finished_at.
  const old = nimbus.ingestFinishedAt;
  await adminDb.update(schema.documents).set({ ingestFinishedAt: new Date() }).where(eq(schema.documents.id, nimbus.id));
  const afterReingest = await k("What is the liability cap?");
  await adminDb.update(schema.documents).set({ ingestFinishedAt: old }).where(eq(schema.documents.id, nimbus.id));
  check("re-ingested document, a different key", base !== afterReingest);

  // Store a fake answer, read it back, and from another org.
  const fake: CachedAnswer = { retrieval: { status: "done", sources: [] }, answer: "cache test", verdict: "verified", citations: [] };
  await putCachedAnswer(anna, base, matter, fake);
  check("stored answer is read back", (await getCachedAnswer(anna, base))?.answer === "cache test");
  check("another org can't read it, even with the key (RLS)", (await getCachedAnswer(tom, base)) === null);
  await putCachedAnswer(anna, `${base}-u`, matter, { ...fake, verdict: "unsupported" });
  check("unsupported answers are not cached", (await getCachedAnswer(anna, `${base}-u`)) === null);
  // A calculation source has no document (documentId ""); caching such an answer must work
  // (it failed with "invalid input syntax for type uuid", which also skipped the audit entry).
  const calcSource = { n: 1, chunkId: "calc:test", documentId: "", documentTitle: "Calculation", sectionPath: null, page: null, relevance: null, note: "Calculation: 12 * 18500 = 222,000" };
  let cachedWithCalc = true;
  try { await putCachedAnswer(anna, `${base}-calc`, matter, { ...fake, retrieval: { status: "done", sources: [calcSource] } }); } catch { cachedWithCalc = false; }
  check("an answer with a calculation source (no document) is cached", cachedWithCalc && (await getCachedAnswer(anna, `${base}-calc`))?.answer === "cache test");
  await adminDb.delete(schema.answerCache).where(eq(schema.answerCache.key, base));
  await adminDb.delete(schema.answerCache).where(eq(schema.answerCache.key, `${base}-calc`));
}
