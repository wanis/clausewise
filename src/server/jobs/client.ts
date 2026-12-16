import { Inngest } from "inngest";

// INNGEST_DEV=1 (in .env) points the SDK at the local dev server on :8288.
export const inngest = new Inngest({ id: "clausewise" });
