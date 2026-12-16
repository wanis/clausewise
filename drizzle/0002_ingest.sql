DROP INDEX "documents_matter_sha_idx";--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "chunker" text DEFAULT 'clause-v1' NOT NULL;--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "token_estimate" integer;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "filename" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "mime_type" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "byte_size" integer;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "page_count" integer;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "chunk_count" integer;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "ingest_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "ingest_finished_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_matter_sha_uniq" ON "documents" USING btree ("matter_id","sha256");