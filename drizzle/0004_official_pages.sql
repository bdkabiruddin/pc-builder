CREATE TABLE "manufacturer_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"manufacturer_id" uuid NOT NULL,
	"url" text NOT NULL,
	"status" text NOT NULL,
	"product_id" uuid,
	"category_code" text,
	"title" text,
	"name" text,
	"model_number" text,
	"image_url" text,
	"score" smallint,
	"reasons" jsonb,
	"checked_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manufacturer_pages_status_valid" CHECK ("manufacturer_pages"."status" in ('linked', 'created', 'candidate', 'ignored', 'error'))
);
--> statement-breakpoint
ALTER TABLE "collection_runs" ADD COLUMN "job" text DEFAULT 'price-collection' NOT NULL;--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN "catalog_sync_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN "catalog_sync_config" jsonb;--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN "catalog_sync_note" text;--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN "catalog_sync_last_run_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN "catalog_sync_blocked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manufacturers" ADD COLUMN "catalog_sync_last_error" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "origin" text DEFAULT 'curated' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "image_url" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "official_title" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "official_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manufacturer_pages" ADD CONSTRAINT "manufacturer_pages_manufacturer_id_manufacturers_id_fk" FOREIGN KEY ("manufacturer_id") REFERENCES "public"."manufacturers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manufacturer_pages" ADD CONSTRAINT "manufacturer_pages_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "manufacturer_pages_url_unique" ON "manufacturer_pages" USING btree ("manufacturer_id","url");--> statement-breakpoint
CREATE INDEX "manufacturer_pages_status_idx" ON "manufacturer_pages" USING btree ("status");