import type { UIMessage } from "ai";
import type { Verdict } from "./policy";
import type { VerifiedCitation } from "./verify-citations";

export type AskSource = {
  n: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  sectionPath: string | null;
  page: number | null;
  relevance: number | null; // re-rank score
  note?: string; // a calculation source: its text (it has no document to link to)
};

/** Data parts streamed alongside the answer text. */
export type AskDataParts = {
  retrieval: {
    status: "searching" | "done";
    question?: string; // standalone question after rewrite
    rewritten?: boolean;
    reranker?: string | null;
    topRelevance?: number | null;
    needsReview?: boolean;
    sources?: AskSource[];
    timings?: { embedMs: number; sqlMs: number; rerankMs: number };
    cached?: boolean; // served from the answer cache (M9)
    analysis?: { type: string | null; subject: string | null; subjectAs: string[]; searchedFor: string | null }; // M11 step 3
  };
  citations: {
    status: "checking" | "done";
    verdict?: Verdict;
    items?: VerifiedCitation[];
    answer?: string; // final text when the citation guard removed markers after streaming (M11)
    dropped?: number[];
    absence?: { title: string; checked: number; maxRelevance: number }[]; // M11: what the absence sweep checked
  };
};

export type AskUIMessage = UIMessage<never, AskDataParts>;
