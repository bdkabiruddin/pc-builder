CREATE TYPE "public"."listing_status" AS ENUM('candidate', 'confirmed', 'rejected', 'gone', 'broken');--> statement-breakpoint
ALTER TYPE "public"."price_kind" ADD VALUE 'scraped' BEFORE 'manual';--> statement-breakpoint
CREATE TABLE "collection_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" text NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"stats" jsonb,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "job_leases" (
	"name" text PRIMARY KEY NOT NULL,
	"holder" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retailer_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"retailer_id" uuid NOT NULL,
	"url" text NOT NULL,
	"status" "listing_status" DEFAULT 'candidate' NOT NULL,
	"match_method" text NOT NULL,
	"match_score" smallint,
	"match_reasons" jsonb,
	"external_title" text,
	"external_sku" text,
	"current_observation_id" uuid,
	"last_availability" "availability",
	"last_checked_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
	"consecutive_failures" smallint DEFAULT 0 NOT NULL,
	"last_error" text,
	"last_http_status" smallint,
	"pending_amount_minor" bigint,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retailer_listings_score_range" CHECK ("retailer_listings"."match_score" is null or "retailer_listings"."match_score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "price_observations" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "price_observations" ADD COLUMN "listing_id" uuid;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "collection_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "collection_config" jsonb;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "collection_note" text;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "collection_blocked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "collection_last_error" text;--> statement-breakpoint
ALTER TABLE "retailers" ADD COLUMN "collection_last_run_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retailer_listings" ADD CONSTRAINT "retailer_listings_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retailer_listings" ADD CONSTRAINT "retailer_listings_retailer_id_retailers_id_fk" FOREIGN KEY ("retailer_id") REFERENCES "public"."retailers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retailer_listings" ADD CONSTRAINT "retailer_listings_current_observation_id_price_observations_id_fk" FOREIGN KEY ("current_observation_id") REFERENCES "public"."price_observations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retailer_listings_url_unique" ON "retailer_listings" USING btree ("retailer_id","url");--> statement-breakpoint
CREATE UNIQUE INDEX "retailer_listings_one_confirmed" ON "retailer_listings" USING btree ("product_id","retailer_id") WHERE "retailer_listings"."status" = 'confirmed';--> statement-breakpoint
CREATE INDEX "retailer_listings_product_idx" ON "retailer_listings" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "retailer_listings_due_idx" ON "retailer_listings" USING btree ("status","next_check_at");--> statement-breakpoint
ALTER TABLE "price_observations" ADD CONSTRAINT "price_observations_listing_id_retailer_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."retailer_listings"("id") ON DELETE set null ON UPDATE no action;