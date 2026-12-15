ALTER TABLE "client_pendings" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "signer_name" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "signer_role" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "signer_registry" text;