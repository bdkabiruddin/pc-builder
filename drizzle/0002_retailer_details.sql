ALTER TABLE "retailers" ADD COLUMN "kind" text DEFAULT 'retailer' NOT NULL;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "locations" text;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "retailers_region_idx" ON "retailers" USING btree ("region_code");--> statement-breakpoint
ALTER TABLE "retailers" ADD CONSTRAINT "retailers_kind_valid" CHECK ("retailers"."kind" in ('retailer', 'distributor', 'marketplace'));