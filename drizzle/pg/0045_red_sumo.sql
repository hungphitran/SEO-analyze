CREATE TABLE "seo_alert_configs" (
	"project_id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"webhook_url" text,
	"click_drop_threshold_pct" integer DEFAULT 25 NOT NULL,
	"alert_on_new_critical_issues" boolean DEFAULT true NOT NULL,
	"alert_on_cwv_degradation" boolean DEFAULT true NOT NULL,
	"updated_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seo_alert_events" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"alert_type" text NOT NULL,
	"severity" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"webhook_delivered_at" text,
	"webhook_error" text,
	"acknowledged_at" text,
	"created_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL
);
--> statement-breakpoint
ALTER TABLE "seo_alert_configs" ADD CONSTRAINT "seo_alert_configs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_alert_configs" ADD CONSTRAINT "seo_alert_configs_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_alert_events" ADD CONSTRAINT "seo_alert_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_alert_events" ADD CONSTRAINT "seo_alert_events_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seo_alert_configs_organization_idx" ON "seo_alert_configs" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seo_alert_events_project_dedupe_idx" ON "seo_alert_events" USING btree ("project_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "seo_alert_events_project_created_idx" ON "seo_alert_events" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_alert_events_organization_idx" ON "seo_alert_events" USING btree ("organization_id");