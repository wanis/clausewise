/**
 * 🔴 D7: playbooks as data. A playbook is the organisation's negotiating
 * position, per clause type:
 *   standard position   what we want
 *   fallback position   what we accept if the counterparty pushes back
 *   severity            how bad it is if the clause is missing / deviates
 *   guidance            notes for the reviewing lawyer (and the model)
 *
 * DORA (Regulation (EU) 2022/2554) Art. 30 lists the contract provisions a
 * financial entity's ICT contracts must contain: paragraph 2 for all ICT
 * services, paragraph 3 additionally for services supporting critical or
 * important functions. Public, checkable rules: a good compliance-check demo.
 *
 * severityIfMissing "none" inverts a rule: absence is what we want
 * (e.g. no non-solicitation obligation on the bank).
 */
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { schema } from "@/server/db";
import type { ClauseType } from "./taxonomy";

type Sev = "high" | "medium" | "low" | "none";
export type RuleSpec = {
  key: string;
  title: string;
  ref?: string;
  clauseType: ClauseType;
  standardPosition: string;
  fallbackPosition?: string;
  severityIfMissing: Sev;
  severityIfDeviates: Sev;
  guidance?: string;
};
export type PlaybookSpec = { key: string; name: string; contractType: string; description: string; rules: RuleSpec[] };

export const DORA_ART30: PlaybookSpec = {
  key: "dora-art30",
  name: "DORA Art. 30: ICT services supporting critical or important functions",
  contractType: "ict_services",
  description: "Required contractual provisions under Regulation (EU) 2022/2554, Art. 30(2) and 30(3).",
  rules: [
    {
      key: "service-description", title: "Description of functions and ICT services", ref: "Art. 30(2)(a)", clauseType: "service_description",
      standardPosition: "A clear and complete description of all functions and ICT services to be provided by the ICT third-party service provider.",
      fallbackPosition: "A description in a schedule that the agreement incorporates.",
      severityIfMissing: "high", severityIfDeviates: "medium",
    },
    {
      key: "subcontracting", title: "Subcontracting of critical or important functions", ref: "Art. 30(2)(a)", clauseType: "subcontracting",
      standardPosition: "States whether subcontracting of an ICT service supporting a critical or important function, or material parts of it, is permitted and, if so, the conditions that apply (such as prior written consent).",
      fallbackPosition: "Subcontracting allowed only with prior written notice and a right to object or terminate.",
      severityIfMissing: "high", severityIfDeviates: "high",
    },
    {
      key: "data-location", title: "Locations of services and data, advance notice of changes", ref: "Art. 30(2)(b)", clauseType: "data_location",
      standardPosition: "Names the regions or countries where the services are provided and where data is processed and stored, and requires the provider to notify the financial entity in advance if it envisages changing those locations.",
      fallbackPosition: "Locations restricted to the EU/EEA, with advance notice of any change.",
      severityIfMissing: "high", severityIfDeviates: "high",
    },
    {
      key: "data-protection", title: "Availability, authenticity, integrity and confidentiality of data", ref: "Art. 30(2)(c)", clauseType: "data_protection_security",
      standardPosition: "Provisions on availability, authenticity, integrity and confidentiality in relation to the protection of data, including personal data.",
      fallbackPosition: "Security measures to a named standard (e.g. ISO/IEC 27001) plus confidentiality obligations covering customer data.",
      severityIfMissing: "high", severityIfDeviates: "medium",
    },
    {
      key: "data-return", title: "Access, recovery and return of data", ref: "Art. 30(2)(d)", clauseType: "exit_transition",
      standardPosition: "Ensures access to, recovery and return of personal and non-personal data in an easily accessible format if the provider becomes insolvent, is resolved or discontinues its business, or if the agreement is terminated.",
      fallbackPosition: "Return of all data in a machine-readable format on termination, followed by secure deletion.",
      severityIfMissing: "high", severityIfDeviates: "medium",
      guidance: "Check that insolvency, resolution and discontinuation are covered, not only termination.",
    },
    {
      key: "service-levels", title: "Service levels with precise performance targets", ref: "Art. 30(2)(e), 30(3)(a)", clauseType: "service_levels",
      standardPosition: "Full service level descriptions, including updates, with precise quantitative and qualitative performance targets that allow the financial entity to monitor the services and take corrective action without undue delay when service levels are not met.",
      fallbackPosition: "A quantitative availability target with service credits and monthly reporting.",
      severityIfMissing: "high", severityIfDeviates: "medium",
    },
    {
      key: "incident-assistance", title: "Assistance with ICT incidents at no or pre-agreed cost", ref: "Art. 30(2)(f)", clauseType: "incident_management",
      standardPosition: "The provider must assist the financial entity when an ICT incident related to the service occurs, at no additional cost or at a cost determined in advance.",
      fallbackPosition: "Incident assistance at rates fixed in the agreement.",
      severityIfMissing: "high", severityIfDeviates: "medium",
      guidance: "Notification alone is not assistance.",
    },
    {
      key: "cooperation-authorities", title: "Full cooperation with competent and resolution authorities", ref: "Art. 30(2)(g)", clauseType: "cooperation_authorities",
      standardPosition: "The provider must fully cooperate with the competent authorities and the resolution authorities of the financial entity, including persons appointed by them.",
      severityIfMissing: "high", severityIfDeviates: "medium",
    },
    {
      key: "termination-rights", title: "Termination rights and minimum notice periods", ref: "Art. 30(2)(h), Art. 28(7)", clauseType: "termination",
      standardPosition: "Termination rights and minimum notice periods in line with supervisors' expectations, including termination where the provider breaches laws or the contract, where circumstances could alter performance, where ICT risk management is weak, or where supervision is impeded (Art. 28(7)).",
      fallbackPosition: "Termination for material breach plus immediate termination where a competent authority can no longer supervise the arrangement.",
      severityIfMissing: "high", severityIfDeviates: "high",
    },
    {
      key: "security-training", title: "Participation in security awareness and resilience training", ref: "Art. 30(2)(i)", clauseType: "security_training",
      standardPosition: "Sets the conditions for the provider's participation in the financial entity's ICT security awareness programmes and digital operational resilience training.",
      fallbackPosition: "The provider agrees to take part on the financial entity's reasonable request.",
      severityIfMissing: "medium", severityIfDeviates: "low",
    },
    {
      key: "reporting-developments", title: "Reporting of developments affecting service delivery", ref: "Art. 30(3)(b)", clauseType: "incident_management",
      standardPosition: "Notice periods and reporting obligations of the provider, including notification of any development that might materially affect its ability to provide the services in line with the agreed service levels.",
      fallbackPosition: "Prompt notification of incidents and of material changes to the provider's organisation or services.",
      severityIfMissing: "high", severityIfDeviates: "medium",
      guidance: "Incident notification covers part of this; check for notice of other material developments.",
    },
    {
      key: "business-continuity", title: "Business contingency plans, tested", ref: "Art. 30(3)(c)", clauseType: "business_continuity",
      standardPosition: "The provider must implement and test business contingency plans and have ICT security measures, tools and policies giving an appropriate level of security.",
      fallbackPosition: "A business continuity plan with at least annual testing and a summary of results shared with the financial entity.",
      severityIfMissing: "high", severityIfDeviates: "medium",
    },
    {
      key: "tlpt", title: "Participation in threat-led penetration testing (TLPT)", ref: "Art. 30(3)(d)", clauseType: "security_testing",
      standardPosition: "The provider must participate and fully cooperate in the financial entity's threat-led penetration testing (TLPT) under Articles 26 and 27.",
      fallbackPosition: "Cooperation with pooled TLPT where the provider serves several financial entities.",
      severityIfMissing: "high", severityIfDeviates: "medium",
    },
    {
      key: "audit-access", title: "Unrestricted access, inspection and audit rights", ref: "Art. 30(3)(e)", clauseType: "audit_access",
      standardPosition: "Unrestricted rights of access, inspection and audit for the financial entity, an appointed third party and the competent authority, including copies of documents on-site, not limited by other arrangements; the provider must cooperate fully, and the scope, procedures and frequency of audits are set out.",
      fallbackPosition: "Audit rights on reasonable notice, with alternative assurance (e.g. pooled audits) where other clients' rights are affected (Art. 30(3)(e)(ii)).",
      severityIfMissing: "high", severityIfDeviates: "high",
    },
    {
      key: "exit-strategy", title: "Exit strategy with mandatory transition period", ref: "Art. 30(3)(f)", clauseType: "exit_transition",
      standardPosition: "An exit strategy with a mandatory adequate transition period, during which the provider keeps providing the services, so the financial entity can migrate to another provider or in-house.",
      fallbackPosition: "Transition assistance of at least six months after termination.",
      severityIfMissing: "high", severityIfDeviates: "high",
    },
  ],
};

export const BANK_NDA: PlaybookSpec = {
  key: "bank-nda",
  name: "NDA playbook (Spree Capital Bank as disclosing party)",
  contractType: "nda",
  description: "Our standard positions for one-way NDAs where the bank discloses information.",
  rules: [
    {
      key: "ci-definition", title: "Definition of Confidential Information", clauseType: "confidentiality",
      standardPosition: "Confidential Information covers all information disclosed in connection with the purpose, in any form (written, oral, electronic), whether or not marked.",
      fallbackPosition: "Information that is marked confidential or would reasonably be understood to be confidential.",
      severityIfMissing: "high", severityIfDeviates: "medium",
    },
    {
      key: "exclusions", title: "Exclusions from confidentiality", clauseType: "confidentiality",
      standardPosition: "Only the standard exclusions: information that is public through no fault of the recipient, already lawfully known, independently developed, or received from a third party without a duty of confidence.",
      fallbackPosition: "Public information and information already known to the recipient.",
      severityIfMissing: "medium", severityIfDeviates: "medium",
    },
    {
      key: "purpose", title: "Use only for the purpose", clauseType: "confidentiality",
      standardPosition: "The recipient may use Confidential Information only for the defined purpose of the transaction.",
      severityIfMissing: "high", severityIfDeviates: "high",
    },
    {
      key: "permitted-disclosure", title: "Permitted disclosures (need to know, regulators)", clauseType: "confidentiality",
      standardPosition: "The recipient may disclose only to its employees and professional advisers who need to know and are bound by confidentiality, and to regulators or courts where required by law, with prior notice to the bank where lawful.",
      severityIfMissing: "medium", severityIfDeviates: "medium",
      guidance: "Without this clause, disclosure to advisers is technically a breach; the bank also wants notice before any compelled disclosure.",
    },
    {
      key: "duration", title: "Duration of the confidentiality obligations", clauseType: "term_renewal",
      standardPosition: "Confidentiality obligations last at least five years after the last disclosure.",
      fallbackPosition: "Three years.",
      severityIfMissing: "medium", severityIfDeviates: "medium",
    },
    {
      key: "return-destruction", title: "Return or destruction of information", clauseType: "return_destruction",
      standardPosition: "On request, and in any case at the end, the recipient returns or destroys all Confidential Information and confirms this in writing; copies required by law may be kept under continuing confidentiality.",
      fallbackPosition: "Return or destruction on request.",
      severityIfMissing: "medium", severityIfDeviates: "low",
    },
    {
      key: "remedies", title: "Remedies for breach", clauseType: "penalties_remedies",
      standardPosition: "A contractual penalty payable by the recipient for each culpable breach, without prejudice to further damages, and the right to seek injunctive relief.",
      fallbackPosition: "Damages and injunctive relief, without a contractual penalty.",
      severityIfMissing: "low", severityIfDeviates: "low",
    },
    {
      key: "governing-law", title: "Governing law and jurisdiction", clauseType: "governing_law",
      standardPosition: "German law; exclusive jurisdiction of the courts of Berlin.",
      fallbackPosition: "German law with another German venue.",
      severityIfMissing: "medium", severityIfDeviates: "medium",
    },
    {
      key: "no-non-solicit", title: "No non-solicitation obligation on the bank", clauseType: "non_solicitation",
      standardPosition: "The NDA imposes no non-solicitation or non-hire obligation on the bank.",
      severityIfMissing: "none", severityIfDeviates: "medium",
      guidance: "Absence is the standard position. If such a clause exists, it deviates.",
    },
  ],
};

export const PLAYBOOKS = [DORA_ART30, BANK_NDA];

type Db = PostgresJsDatabase<typeof schema>;

/** Idempotent: upsert playbooks by key, replace their rules. Run as owner (seed). */
export async function seedPlaybooks(db: Db, orgId: string) {
  const { playbooks, playbookRules } = schema;
  for (const pb of PLAYBOOKS) {
    const [existing] = await db.select({ id: playbooks.id }).from(playbooks).where(and(eq(playbooks.orgId, orgId), eq(playbooks.key, pb.key)));
    const id =
      existing?.id ??
      (await db.insert(playbooks).values({ orgId, key: pb.key, name: pb.name, contractType: pb.contractType, description: pb.description }).returning({ id: playbooks.id }))[0].id;
    if (existing) await db.update(playbooks).set({ name: pb.name, description: pb.description }).where(eq(playbooks.id, id));
    // Rules referenced by findings can't be deleted; update in place by key, insert new ones.
    const current = await db.select({ id: playbookRules.id, key: playbookRules.key }).from(playbookRules).where(eq(playbookRules.playbookId, id));
    for (const [position, r] of pb.rules.entries()) {
      const values = {
        position,
        title: r.title,
        ref: r.ref ?? null,
        clauseType: r.clauseType,
        standardPosition: r.standardPosition,
        fallbackPosition: r.fallbackPosition ?? null,
        severityIfMissing: r.severityIfMissing,
        severityIfDeviates: r.severityIfDeviates,
        guidance: r.guidance ?? null,
      };
      const match = current.find((c) => c.key === r.key);
      if (match) await db.update(playbookRules).set(values).where(eq(playbookRules.id, match.id));
      else await db.insert(playbookRules).values({ orgId, playbookId: id, key: r.key, ...values });
    }
  }
}
