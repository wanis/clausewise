CREATE TABLE "trace_refs" (
	"org_id" uuid NOT NULL,
	"trace_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trace_refs_trace_id_document_id_pk" PRIMARY KEY("trace_id","document_id")
);
--> statement-breakpoint
ALTER TABLE "trace_refs" ADD CONSTRAINT "trace_refs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trace_refs" ADD CONSTRAINT "trace_refs_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trace_refs_document_idx" ON "trace_refs" USING btree ("document_id");--> statement-breakpoint
ALTER TABLE trace_refs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON trace_refs USING (org_id = app_current_org()) WITH CHECK (org_id = app_current_org());
