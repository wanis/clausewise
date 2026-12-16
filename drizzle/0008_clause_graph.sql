CREATE TYPE "public"."edge_type" AS ENUM('references', 'excepts', 'defines');--> statement-breakpoint
CREATE TABLE "clause_edges" (
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"src_chunk_id" uuid NOT NULL,
	"dst_chunk_id" uuid NOT NULL,
	"type" "edge_type" NOT NULL,
	"label" text NOT NULL,
	"evidence" text NOT NULL,
	"confidence" real NOT NULL,
	"method" text NOT NULL,
	"extractor_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clause_edges_src_chunk_id_dst_chunk_id_type_pk" PRIMARY KEY("src_chunk_id","dst_chunk_id","type")
);
--> statement-breakpoint
ALTER TABLE "clause_edges" ADD CONSTRAINT "clause_edges_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clause_edges" ADD CONSTRAINT "clause_edges_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clause_edges" ADD CONSTRAINT "clause_edges_src_chunk_id_chunks_id_fk" FOREIGN KEY ("src_chunk_id") REFERENCES "public"."chunks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clause_edges" ADD CONSTRAINT "clause_edges_dst_chunk_id_chunks_id_fk" FOREIGN KEY ("dst_chunk_id") REFERENCES "public"."chunks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clause_edges_dst_idx" ON "clause_edges" USING btree ("dst_chunk_id","type");--> statement-breakpoint
CREATE INDEX "clause_edges_document_idx" ON "clause_edges" USING btree ("document_id");--> statement-breakpoint
ALTER TABLE clause_edges ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON clause_edges USING (org_id = app_current_org()) WITH CHECK (org_id = app_current_org());
