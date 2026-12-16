/** Fixed seed UUIDs, so tests and bookmarks survive a re-seed. */
export const SEED = {
  orgs: { spree: "0a000000-0000-4000-8000-000000000001", nordlicht: "0b000000-0000-4000-8000-000000000002" },
  users: {
    anna: "a0000000-0000-4000-8000-000000000001",
    jonas: "a0000000-0000-4000-8000-000000000002",
    mira: "a0000000-0000-4000-8000-000000000003",
    tom: "b0000000-0000-4000-8000-000000000004",
  },
  matters: {
    cloudVendor: "c0000000-0000-4000-8000-000000000001",
    falcon: "c0000000-0000-4000-8000-000000000002",
    reinsurance: "c0000000-0000-4000-8000-000000000003",
    corpus: "c0000000-0000-4000-8000-000000000004", // CUAD practice corpus (evals)
    amendment: "c0000000-0000-4000-8000-000000000005", // M11: Nimbus agreement + its First Amendment (pnpm seed:amendment)
  },
} as const;
