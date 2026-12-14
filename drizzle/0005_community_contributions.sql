CREATE TABLE "contributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "contributions_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"product_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"field" text NOT NULL,
	"proposed_value" jsonb,
	"proposed_text" text,
	"current_value" jsonb,
	"source_url" text,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"applied_value" jsonb,
	"review_note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contributions_kind_valid" CHECK ("contributions"."kind" in ('spec', 'product', 'report')),
	CONSTRAINT "contributions_status_valid" CHECK ("contributions"."status" in ('pending', 'accepted', 'rejected')),
	CONSTRAINT "contributions_reviewed_consistent" CHECK (("contributions"."status" = 'pending') = ("contributions"."reviewed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "corrections" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contributions_number_unique" ON "contributions" USING btree ("number");--> statement-breakpoint
CREATE INDEX "contributions_status_idx" ON "contributions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "contributions_product_idx" ON "contributions" USING btree ("product_id","status");