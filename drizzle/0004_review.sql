CREATE TYPE "public"."finding_outcome" AS ENUM('compliant', 'fallback', 'deviates', 'missing', 'needs_judgement');--> statement-breakpoint
ALTER TYPE "public"."severity" ADD VALUE 'none';--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "clause_type_probs" jsonb;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "outcome" "finding_outcome" NOT NULL;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "clause_text" text;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "char_start" integer;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "char_end" integer;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "quote_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "llm_outcome" text;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "support" real;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "matched_chunk_ids" jsonb;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "edited_redline" text;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "comment" text;--> statement-breakpoint
ALTER TABLE "playbook_rules" ADD COLUMN "key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "playbook_rules" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "playbook_rules" ADD COLUMN "title" text NOT NULL;--> statement-breakpoint
ALTER TABLE "playbook_rules" ADD COLUMN "ref" text;--> statement-breakpoint
ALTER TABLE "playbooks" ADD COLUMN "key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "playbooks" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "summary" jsonb;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "playbooks_org_key_uniq" ON "playbooks" USING btree ("org_id","key");