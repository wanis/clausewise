/**
 * Clausewise data model.
 *
 * Conventions:
 * - Every tenant-owned table carries `org_id`, even where it could be derived
 *   through a join. RLS policies (drizzle/0001_rls.sql) need it on the row
 *   itself, and it makes "delete everything for org X" a flat operation.
 * - Matter-level access (ethical walls) is NOT in RLS. It lives in
 *   `matter_members` and is applied inside each query's WHERE clause.
 * - eval_* tables are developer tooling, not tenant data, so they have no org.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

const id = () => uuid("id").primaryKey().defaultRandom();
const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => orgs.id, { onDelete: "cascade" });
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
/** Where an extracted value came from, and how well it was checked (D6). */
const evidenceColumns = () => ({
  charStart: integer("char_start"), // verified quote position in the document text
  charEnd: integer("char_end"),
  quoteVerified: boolean("quote_verified").notNull().default(false),
  support: real("support"), // Jev P(evidence states the claim), calibrated 0-1
  reviewReasons: jsonb("review_reasons"), // why it is "proposed": ["quote_not_found", "low_support", ...]
  extractorVersion: text("extractor_version"),
});

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const userRole = pgEnum("user_role", ["lawyer", "finance", "approver", "admin"]);
export const documentKind = pgEnum("document_kind", ["contract", "policy", "regulation"]);
export const documentStatus = pgEnum("document_status", [
  "uploaded",
  "parsing",
  "chunking",
  "embedding",
  "ready",
  "failed",
]);
export const confidence = pgEnum("confidence", ["high", "medium", "low"]);
// proposed = needs human review; verified = passed the automatic checks (quote found,
// Jev support >= 0.7, values parse); confirmed / rejected = a human decided (M6).
export const obligationStatus = pgEnum("obligation_status", ["proposed", "verified", "confirmed", "rejected"]);
export const severity = pgEnum("severity", ["high", "medium", "low", "none"]); // none = compliant finding
// Playbook review (M5): compliant = meets the standard position; fallback = meets
// the fallback only; deviates; missing = no clause addresses the rule at all;
// needs_judgement = the two independent judgments (LLM, Jev) disagree.
export const findingOutcome = pgEnum("finding_outcome", ["compliant", "fallback", "deviates", "missing", "needs_judgement"]);
export const findingDecision = pgEnum("finding_decision", ["accept", "edit", "reject"]);
// pending = open (proposed_action null: the agent is still proposing; set: waiting
// for a person); executed = the approved (or edited) action ran; rejected = closed
// without action; failed = the agent or the action errored.
export const approvalStatus = pgEnum("approval_status", [
  "pending",
  "approved",
  "edited",
  "rejected",
  "executed",
  "failed",
]);
export const actorType = pgEnum("actor_type", ["user", "ai", "system"]);

// ---------------------------------------------------------------------------
// Tenancy & access
// ---------------------------------------------------------------------------
export const orgs = pgTable("orgs", {
  id: id(),
  name: text("name").notNull(),
  region: text("region").notNull(), // e.g. "eu-central-1": where this tenant's data must live
  createdAt: createdAt(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    role: userRole("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("users_org_idx").on(t.orgId)],
);

export const matters = pgTable(
  "matters",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    clientRef: text("client_ref"),
    createdAt: createdAt(),
  },
  (t) => [index("matters_org_idx").on(t.orgId)],
);

/** The ACL. No row = no access. An ethical wall is a deliberate missing row. */
export const matterMembers = pgTable(
  "matter_members",
  {
    orgId: orgId(),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.matterId, t.userId] }),
    index("matter_members_user_idx").on(t.userId),
  ],
);

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------
export const documents = pgTable(
  "documents",
  {
    id: id(),
    orgId: orgId(),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: documentKind("kind").notNull(),
    lang: text("lang").notNull().default("en"), // drives the text-search config later (D2)
    status: documentStatus("status").notNull().default("uploaded"),
    sha256: text("sha256").notNull(),
    storagePath: text("storage_path"),
    filename: text("filename"),
    mimeType: text("mime_type"),
    byteSize: integer("byte_size"),
    pageCount: integer("page_count"),
    chunkCount: integer("chunk_count"),
    error: text("error"),
    ingestStartedAt: timestamp("ingest_started_at", { withTimezone: true }),
    ingestFinishedAt: timestamp("ingest_finished_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("documents_org_matter_idx").on(t.orgId, t.matterId),
    // Dedupe: same file uploaded twice into the same matter is one document.
    uniqueIndex("documents_matter_sha_uniq").on(t.matterId, t.sha256),
  ],
);

export const documentPages = pgTable(
  "document_pages",
  {
    orgId: orgId(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    pageNo: integer("page_no").notNull(),
    charStart: integer("char_start").notNull(), // offset of this page in the full document text
    text: text("text").notNull(),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.pageNo] })],
);

export const chunks = pgTable(
  "chunks",
  {
    id: id(),
    orgId: orgId(),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"), // parent-child retrieval: match small, send parent (D1)
    ord: integer("ord").notNull(),
    sectionPath: text("section_path"), // "7 > 7.1 Liability"
    clauseType: text("clause_type"), // classified in M5 (taxonomy.ts), top Jev choice
    clauseTypeProbs: jsonb("clause_type_probs"), // all labels with p >= 0.2 (a clause can cover two topics)
    pageFrom: integer("page_from"),
    pageTo: integer("page_to"),
    charStart: integer("char_start"),
    charEnd: integer("char_end"),
    text: text("text").notNull(),
    contextHeader: text("context_header"), // "Doc: MSA Acme 2024 / Section 7 Liability"
    embedding: vector("embedding", { dimensions: 1536 }),
    embeddingModel: text("embedding_model"), // so a model change can find what to re-embed
    chunker: text("chunker").notNull().default("clause-v1"), // "clause-v1" | "fixed-800": for the M2 comparison
    tokenEstimate: integer("token_estimate"),
    tsv: tsvector("tsv").generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(context_header, '') || ' ' || text)`,
    ),
    createdAt: createdAt(),
  },
  (t) => [
    index("chunks_embedding_hnsw_idx")
      .using("hnsw", t.embedding.op("vector_cosine_ops"))
      .with({ m: 16, ef_construction: 64 }),
    index("chunks_tsv_gin_idx").using("gin", t.tsv),
    index("chunks_org_matter_idx").on(t.orgId, t.matterId),
    index("chunks_document_idx").on(t.documentId, t.ord),
  ],
);

// ---------------------------------------------------------------------------
// Extraction & review
// ---------------------------------------------------------------------------
export const obligations = pgTable(
  "obligations",
  {
    id: id(),
    orgId: orgId(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    chunkId: uuid("chunk_id").references(() => chunks.id, { onDelete: "set null" }),
    party: text("party").notNull(),
    obligation: text("obligation").notNull(),
    trigger: text("trigger"),
    dueDate: date("due_date"),
    amount: numeric("amount", { precision: 18, scale: 2 }),
    currency: text("currency"),
    evidenceQuote: text("evidence_quote").notNull(),
    confidence: confidence("confidence").notNull(), // the model's own, kept for comparison only
    status: obligationStatus("status").notNull().default("proposed"),
    kind: text("kind"), // payment | notice | reporting | delivery | ...
    ...evidenceColumns(),
    createdAt: createdAt(),
  },
  (t) => [index("obligations_document_idx").on(t.documentId)],
);

/**
 * Document-level key terms (one row per term per document): parties, effective
 * date, term, renewal, notice period, governing law, liability cap, expiry.
 * `normalized` holds the machine-usable value (ISO date, months, days, amount),
 * which code uses to compute deadlines; `value` is the human-readable summary.
 */
export const keyTerms = pgTable(
  "key_terms",
  {
    id: id(),
    orgId: orgId(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    chunkId: uuid("chunk_id").references(() => chunks.id, { onDelete: "set null" }),
    term: text("term").notNull(),
    value: text("value"),
    normalized: jsonb("normalized"),
    evidenceQuote: text("evidence_quote"),
    status: obligationStatus("status").notNull().default("proposed"),
    ...evidenceColumns(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("key_terms_document_term_uniq").on(t.documentId, t.term)],
);

export const playbooks = pgTable(
  "playbooks",
  {
    id: id(),
    orgId: orgId(),
    key: text("key").notNull(), // stable id for seeding, e.g. "dora-art30"
    name: text("name").notNull(),
    contractType: text("contract_type").notNull(),
    description: text("description"),
    profile: jsonb("profile"), // M11: whose side it protects + topics (src/server/review/perspective.ts)
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("playbooks_org_key_uniq").on(t.orgId, t.key)],
);

export const playbookRules = pgTable(
  "playbook_rules",
  {
    id: id(),
    orgId: orgId(),
    playbookId: uuid("playbook_id")
      .notNull()
      .references(() => playbooks.id, { onDelete: "cascade" }),
    key: text("key").notNull(), // stable per playbook, e.g. "data-location"
    position: integer("position").notNull().default(0), // display order
    title: text("title").notNull(),
    ref: text("ref"), // e.g. "DORA Art. 30(2)(b)"
    clauseType: text("clause_type").notNull(), // taxonomy.ts; also how matching clauses are found
    standardPosition: text("standard_position").notNull(),
    fallbackPosition: text("fallback_position"),
    severityIfMissing: severity("severity_if_missing").notNull(),
    severityIfDeviates: severity("severity_if_deviates").notNull(),
    guidance: text("guidance"),
  },
  (t) => [index("playbook_rules_playbook_idx").on(t.playbookId)],
);

export const reviews = pgTable("reviews", {
  id: id(),
  orgId: orgId(),
  documentId: uuid("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  playbookId: uuid("playbook_id")
    .notNull()
    .references(() => playbooks.id),
  status: text("status").notNull().default("running"), // running | done | failed
  summary: jsonb("summary"), // severity counts, timings, tokens
  error: text("error"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const findings = pgTable(
  "findings",
  {
    id: id(),
    orgId: orgId(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    ruleId: uuid("rule_id")
      .notNull()
      .references(() => playbookRules.id),
    chunkId: uuid("chunk_id").references(() => chunks.id, { onDelete: "set null" }), // null = "missing" finding
    severity: severity("severity").notNull(),
    outcome: findingOutcome("outcome").notNull(),
    reason: text("reason").notNull(),
    suggestedRedline: text("suggested_redline"),
    clauseText: text("clause_text"), // snapshot of the reviewed clause, for the redline diff
    evidenceQuote: text("evidence_quote"),
    charStart: integer("char_start"),
    charEnd: integer("char_end"),
    quoteVerified: boolean("quote_verified").notNull().default(false),
    llmOutcome: text("llm_outcome"), // judgment 1: the reviewing LLM
    support: real("support"), // judgment 2: Jev P(clause meets the standard position)
    matchedChunkIds: jsonb("matched_chunk_ids"),
    decision: findingDecision("decision"),
    editedRedline: text("edited_redline"), // when the lawyer chose "edit"
    comment: text("comment"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [index("findings_review_idx").on(t.reviewId)],
);

// ---------------------------------------------------------------------------
// Workflow & audit
// ---------------------------------------------------------------------------
export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    orgId: orgId(),
    subjectType: text("subject_type").notNull(), // "finding" | "key_term"
    subjectId: uuid("subject_id").notNull(),
    matterId: uuid("matter_id").references(() => matters.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "cascade" }),
    title: text("title"),
    severity: text("severity"),
    threadId: text("thread_id"), // LangGraph checkpointer thread (= approval id)
    proposedAction: jsonb("proposed_action"), // { tool, args, rationale } from the agent
    status: approvalStatus("status").notNull().default("pending"),
    approverId: uuid("approver_id").references(() => users.id), // assigned approver (null = any approver)
    decision: text("decision"), // approve | edit | revise | reject
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    revisions: integer("revisions").notNull().default(0),
    escalatedAt: timestamp("escalated_at", { withTimezone: true }),
    result: jsonb("result"), // what the executed action did
    comment: text("comment"),
    createdAt: createdAt(),
  },
  (t) => [
    index("approvals_org_status_idx").on(t.orgId, t.status),
    // One open approval per item: a re-run of a review must not queue it twice.
    uniqueIndex("approvals_open_subject_uniq")
      .on(t.subjectType, t.subjectId)
      .where(sql`status = 'pending'`),
  ],
);

/** Tasks created by approved agent actions. approval_id unique = the action is idempotent. */
export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    orgId: orgId(),
    approvalId: uuid("approval_id").references(() => approvals.id, { onDelete: "set null" }),
    matterId: uuid("matter_id").references(() => matters.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    assigneeId: uuid("assignee_id").references(() => users.id),
    dueDate: date("due_date"),
    status: text("status").notNull().default("open"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tasks_approval_uniq").on(t.approvalId)],
);

/**
 * Stand-in for an external system (Slack, Teams, a ticketing tool) that receives
 * webhooks. Not tenant data: it is "the other side". The idempotency key makes a
 * retried delivery land once.
 */
export const webhookDeliveries = pgTable("webhook_deliveries", {
  idempotencyKey: text("idempotency_key").primaryKey(),
  channel: text("channel").notNull(),
  payload: jsonb("payload").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Append-only. The app role gets no UPDATE/DELETE on it (see 0001_rls.sql). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    orgId: orgId(),
    actorType: actorType("actor_type").notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    subjectType: text("subject_type"),
    subjectId: uuid("subject_id"),
    model: text("model"),
    promptVersion: text("prompt_version"),
    inputHash: text("input_hash"),
    output: jsonb("output"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_org_created_idx").on(t.orgId, t.createdAt)],
);

// ---------------------------------------------------------------------------
// Evals (dev tooling, not tenant data)
// ---------------------------------------------------------------------------
export const evalCases = pgTable(
  "eval_cases",
  {
    id: id(),
    suite: text("suite").notNull(),
    input: jsonb("input").notNull(),
    expected: jsonb("expected").notNull(),
  },
  (t) => [index("eval_cases_suite_idx").on(t.suite)],
);

export const evalRuns = pgTable("eval_runs", {
  id: id(),
  suite: text("suite").notNull(),
  gitSha: text("git_sha"),
  config: jsonb("config").notNull(),
  scores: jsonb("scores").notNull(),
  createdAt: createdAt(),
});

export type User = typeof users.$inferSelect;
export type Matter = typeof matters.$inferSelect;

/**
 * Data lineage for erasure (GDPR Art. 17): which Langfuse trace carried which
 * document's text (prompts, retrieved chunks, extraction inputs). You can't
 * erase what you can't find; this index is how erasure finds the traces.
 */
export const traceRefs = pgTable(
  "trace_refs",
  {
    orgId: orgId(),
    traceId: text("trace_id").notNull(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.traceId, t.documentId] }), index("trace_refs_document_idx").on(t.documentId)],
);

/**
 * Answer cache (M9, D13). Key = hash of (pipeline version, normalised question,
 * scope, versions of every document in that scope), never the question alone:
 * a user walled off from a matter must not get its answers, and a re-uploaded
 * contract must not be answered from the old one. Rows hold quotes from the
 * documents, so erasure deletes every row that lists the document.
 */
export const answerCache = pgTable(
  "answer_cache",
  {
    orgId: orgId(),
    key: text("key").notNull(),
    documentIds: uuid("document_ids").array().notNull(), // scope document + source documents (for erasure)
    value: jsonb("value").notNull(), // question, sources, answer, verdict, citations
    hits: integer("hits").notNull().default(0),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.key] }), index("answer_cache_documents_idx").using("gin", t.documentIds)],
);

/**
 * Clause graph (M10, D14): how clauses relate within a contract.
 *   references  src mentions dst ("as set out in Section 4.3")
 *   excepts     src limits, overrides or carves out of dst ("Notwithstanding Section 7.1, ...")
 *   defines     dst defines a term that src uses ("Mandatory Products" means ...)
 * Edges are built by rules (numbering, defined terms) and, for `excepts`, confirmed
 * by Jev. Every edge keeps its evidence and confidence: a wrong edge injects the
 * wrong context with confidence, so edges must be checkable and measurable.
 * Same database as everything else: RLS, ethical walls and erasure (cascade) for free.
 */
export const edgeType = pgEnum("edge_type", ["references", "excepts", "defines"]);
export const clauseEdges = pgTable(
  "clause_edges",
  {
    orgId: orgId(),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    srcChunkId: uuid("src_chunk_id").notNull().references(() => chunks.id, { onDelete: "cascade" }),
    dstChunkId: uuid("dst_chunk_id").notNull().references(() => chunks.id, { onDelete: "cascade" }),
    type: edgeType("type").notNull(),
    label: text("label").notNull(), // "Section 4.3", or the defined term(s)
    evidence: text("evidence").notNull(), // the sentence in src that creates the edge
    confidence: real("confidence").notNull(), // 1 for rule-built, Jev p for confirmed exceptions
    method: text("method").notNull(), // "rule" | "rule+jev"
    extractorVersion: text("extractor_version").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.srcChunkId, t.dstChunkId, t.type] }),
    index("clause_edges_dst_idx").on(t.dstChunkId, t.type),
    index("clause_edges_document_idx").on(t.documentId),
  ],
);

/**
 * M11: one profile per document: what it is, who the parties are (contracts),
 * which actors it defines (regulations), its outline, and parts it refers to but
 * doesn't contain. Every extracted string carries offsets into the document text
 * (verified like citations); see src/server/profile/types.ts for the shape.
 */
export const documentProfiles = pgTable("document_profiles", {
  documentId: uuid("document_id").primaryKey().references(() => documents.id, { onDelete: "cascade" }),
  orgId: orgId(),
  kind: documentKind("kind").notNull(),
  profile: jsonb("profile").notNull(),
  profilerVersion: text("profiler_version").notNull(),
  createdAt: createdAt(),
});

/**
 * M11 step 2: which role a contract party has under a regulation in the same matter
 * ("Nimbus Hosting GmbH is an ICT third-party service provider under DORA, Art. 3(19)").
 * Judged by Jev from the contract's preamble and the role's definition; p >= 0.7 is
 * used in answers while "proposed", 0.3-0.7 is shown as unclear and not used.
 * A lawyer can confirm or reject (status), like obligations.
 */
export const partyRoles = pgTable(
  "party_roles",
  {
    id: id(),
    orgId: orgId(),
    matterId: uuid("matter_id").notNull().references(() => matters.id, { onDelete: "cascade" }),
    contractId: uuid("contract_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    party: text("party").notNull(), // legal name as in the contract profile
    regulationId: uuid("regulation_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // the defined term: "ICT third-party service provider"
    ref: text("ref").notNull(), // "Art. 3(19)"
    definitionChunkId: uuid("definition_chunk_id").references(() => chunks.id, { onDelete: "set null" }),
    p: real("p").notNull(), // Jev: P(the party falls under the definition)
    status: obligationStatus("status").notNull().default("proposed"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    judgeVersion: text("judge_version").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("party_roles_uniq").on(t.contractId, t.party, t.regulationId, t.role),
    index("party_roles_matter_idx").on(t.matterId),
  ],
);
