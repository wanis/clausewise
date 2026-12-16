/**
 * 🔴 D7: the clause taxonomy. One fixed list of clause types for ICT service
 * agreements and NDAs; playbook rules point at these types.
 *
 * Every clause of a document is classified (classify.ts), not only the ones a
 * search finds. That whole-document pass is what makes "missing" findings
 * possible: retrieval can't find what isn't there, but a complete clause map
 * can show that no clause has the type a rule needs.
 *
 * Label names are descriptive (they are sent to Jev), and each description is a
 * concrete situation, with the confusable neighbour named where it matters.
 */
export const CLAUSE_TYPES = {
  definitions: "Defines terms used in the agreement (\"X means ...\").",
  parties_recitals: "Names the parties, the date, or the background and purpose (recitals, WHEREAS).",
  service_description: "Describes the services, functions or deliverables the provider supplies.",
  service_levels: "Availability targets, performance metrics, response times, service credits.",
  fees_payment: "Fees, prices, invoicing, payment terms, price increases.",
  term_renewal: "Start date, duration, and automatic or optional renewal of the agreement.",
  termination: "Rights to end the agreement and the grounds or notice for doing so. Not exit assistance after it ends.",
  exit_transition: "What happens after termination: transition assistance, return or deletion of data, migration support.",
  data_location: "Where services are provided and where data is stored or processed, and changes to those locations.",
  data_protection_security: "Protection of data: security measures, confidentiality, integrity, availability of data, personal data, ISO standards.",
  incident_management: "Reporting of or assistance with security or ICT incidents and outages.",
  business_continuity: "Business continuity or contingency plans, disaster recovery, and testing them.",
  audit_access: "Rights to audit, inspect, access premises or documents, monitor performance.",
  cooperation_authorities: "Cooperation with regulators, supervisors or resolution authorities.",
  security_testing: "Participation in penetration tests or threat-led penetration testing (TLPT).",
  security_training: "Participation in security awareness programmes or resilience training.",
  subcontracting: "Whether and how the provider may use subcontractors or sub-processors.",
  liability: "Limits or exclusions of liability, caps, consequential loss.",
  indemnity: "One party compensating or defending the other against claims.",
  confidentiality: "Keeping the other party's information confidential: what is confidential, exceptions, permitted disclosures.",
  return_destruction: "Returning or destroying confidential information when asked or when the agreement ends.",
  penalties_remedies: "Contractual penalties, liquidated damages, injunctions or other remedies for breach.",
  non_solicitation: "Not hiring or soliciting the other party's employees or customers.",
  intellectual_property: "Ownership or licensing of intellectual property.",
  governing_law: "Which law governs and which courts or arbitration decide disputes.",
  assignment: "Transfer of the agreement or rights to another party, change of control.",
  other: "Anything else: notices, severability, entire agreement, signatures, boilerplate.",
} as const;

export type ClauseType = keyof typeof CLAUSE_TYPES;
export const CLAUSE_TYPE_KEYS = Object.keys(CLAUSE_TYPES) as ClauseType[];

/** A clause "has" a type if Jev gives it at least this probability (a clause can cover two topics). */
export const TYPE_MIN_P = 0.2;
