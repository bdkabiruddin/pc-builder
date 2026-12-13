CREATE TABLE "saved_build_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"revision_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"category_code" text NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "saved_build_items_quantity_range" CHECK ("saved_build_items"."quantity" between 1 and 16)
);
--> statement-breakpoint
CREATE TABLE "saved_build_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"build_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_build_revisions_number_positive" CHECK ("saved_build_revisions"."number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "saved_builds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"edit_token_hash" text NOT NULL,
	"title" text NOT NULL,
	"latest_revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_builds_slug_unique" UNIQUE("slug"),
	CONSTRAINT "saved_builds_slug_format" CHECK ("saved_builds"."slug" ~ '^[A-Za-z0-9]{10}$'),
	CONSTRAINT "saved_builds_title_length" CHECK (char_length("saved_builds"."title") between 1 and 120),
	CONSTRAINT "saved_builds_latest_revision_positive" CHECK ("saved_builds"."latest_revision" >= 1)
);
--> statement-breakpoint
ALTER TABLE "saved_build_items" ADD CONSTRAINT "saved_build_items_revision_id_saved_build_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."saved_build_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_build_items" ADD CONSTRAINT "saved_build_items_category_code_categories_code_fk" FOREIGN KEY ("category_code") REFERENCES "public"."categories"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_build_items" ADD CONSTRAINT "saved_build_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_build_revisions" ADD CONSTRAINT "saved_build_revisions_build_id_saved_builds_id_fk" FOREIGN KEY ("build_id") REFERENCES "public"."saved_builds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_build_items_revision_position_uq" ON "saved_build_items" USING btree ("revision_id","position");--> statement-breakpoint
CREATE INDEX "saved_build_items_product_idx" ON "saved_build_items" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "saved_build_revisions_build_number_uq" ON "saved_build_revisions" USING btree ("build_id","number");