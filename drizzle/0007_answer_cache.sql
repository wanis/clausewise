CREATE TABLE "answer_cache" (
	"org_id" uuid NOT NULL,
	"key" text NOT NULL,
	"document_ids" uuid[] NOT NULL,
	"value" jsonb NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "answer_cache_org_id_key_pk" PRIMARY KEY("org_id","key")
);
--> statement-breakpoint
ALTER TABLE "answer_cache" ADD CONSTRAINT "answer_cache_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "answer_cache_documents_idx" ON "answer_cache" USING gin ("document_ids");--> statement-breakpoint
ALTER TABLE answer_cache ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON answer_cache USING (org_id = app_current_org()) WITH CHECK (org_id = app_current_org());
