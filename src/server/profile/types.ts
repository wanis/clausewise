/**
 * M11 step 1: the shape of a document profile (stored as jsonb in document_profiles).
 *
 * Rule for every field that comes from a model: the model may only SELECT text
 * from the document; code finds it (exact or fuzzy, like citations) and stores
 * the offsets. A string the code can't find is dropped, not trusted.
 */

/** A piece of document text with its absolute offsets (so the viewer can highlight it). */
export type Span = { text: string; charStart: number; charEnd: number };

/** "provider" supplies the goods, services, IP or rights; "recipient" receives or pays for them. */
export const PARTY_SIDES = {
  provider: "Supplies the goods, services, software, intellectual property or rights the agreement is about (supplier, licensor, manufacturer, sponsor's counterparty who performs).",
  recipient: "Receives or pays for what the agreement is about (customer, licensee, buyer, distributor who buys).",
  other: "Neither side clearly: both parties give and receive equally (collaboration, mutual NDA), or a third role such as a guarantor.",
} as const;
export type PartySide = keyof typeof PARTY_SIDES;

export type Party = {
  name: Span; // legal name as written: "Nimbus Hosting GmbH"
  definedAs: Span | null; // the defined term: "Supplier" (from (the "Supplier"))
  address: Span | null;
  aliases: string[]; // short names, built by code: "Nimbus Hosting", "Nimbus"
  side: PartySide | null; // Jev Choice, null if not sure (top p < 0.5)
  sideP: number | null;
};

export type OutlineItem = { number: string | null; heading: string; chunkId: string; charStart: number | null };

export type RoleDefinition = {
  term: string; // "ICT third-party service provider"
  ref: string; // "Art. 3(19)"
  definition: Span; // the whole definition text
  chunkId: string;
  p: number; // Jev: P(the term names an actor: an organisation or person)
};

type Common = {
  documentType: Span | null; // "Cloud Services Agreement", as written in the document
  subject: { summary: string; support: Span } | null; // one line, generated, with a verbatim supporting quote
  outline: OutlineItem[]; // top-level parts, in order (from section paths: code, no model)
  structured: boolean; // false if the parser found < 3 top-level parts: the outline is not reliable
};

export type ContractProfile = Common & {
  kind: "contract" | "policy";
  parties: Party[];
  /** Referenced but not in the document ("Schedule 3" in 5.2, no Schedule 3 heading). Code. */
  missingParts: { label: string; referencedIn: string; chunkId: string }[];
  /**
   * M11: an amendment, side letter or supplement: the agreement it changes, as written (copied, checked),
   * and the contract in the same matter it was matched to (Jev, p >= 0.7), or null when that isn't here.
   */
  amends?: { agreement: Span; date: Span | null; documentId: string | null; p: number | null } | null;
  /** M11: which clauses of that agreement it changes (code, from "Clause 7.2 of the Agreement is deleted …"). */
  changes?: AmendmentChange[];
};

export type AmendmentChange = { clause: string; action: "replaced" | "added" | "deleted" | "amended"; chunkId: string; evidence: string };

export type RegulationProfile = Common & {
  kind: "regulation";
  roles: RoleDefinition[]; // defined terms that name an actor, p >= ROLE_MIN_P
};

export type DocumentProfile = ContractProfile | RegulationProfile;
