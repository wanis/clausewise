ALTER TYPE "public"."obligation_status" ADD VALUE 'verified' BEFORE 'confirmed';--> statement-breakpoint
CREATE TABLE "key_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"chunk_id" uuid,
	"term" text NOT NULL,
	"value" text,
	"normalized" jsonb,
	"evidence_quote" text,
	"status" "obligation_status" DEFAULT 'proposed' NOT NULL,
	"char_start" integer,
	"char_end" integer,
	"quote_verified" boolean DEFAULT false NOT NULL,
	"support" real,
	"review_reasons" jsonb,
	"extractor_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "obligations" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "obligations" ADD COLUMN "char_start" integer;--> statement-breakpoint
ALTER TABLE "obligations" ADD COLUMN "char_end" integer;--> statement-breakpoint
ALTER TABLE "obligations" ADD COLUMN "quote_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "obligations" ADD COLUMN "support" real;--> statement-breakpoint
ALTER TABLE "obligations" ADD COLUMN "review_reasons" jsonb;--> statement-breakpoint
ALTER TABLE "obligations" ADD COLUMN "extractor_version" text;--> statement-breakpoint
ALTER TABLE "key_terms" ADD CONSTRAINT "key_terms_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_terms" ADD CONSTRAINT "key_terms_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_terms" ADD CONSTRAINT "key_terms_chunk_id_chunks_id_fk" FOREIGN KEY ("chunk_id") REFERENCES "public"."chunks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "key_terms_document_term_uniq" ON "key_terms" USING btree ("document_id","term");--> statement-breakpoint
-- Every new tenant table gets the same org isolation as the ones in 0001_rls.sql.
ALTER TABLE key_terms ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON key_terms USING (org_id = app_current_org()) WITH CHECK (org_id = app_current_org());
