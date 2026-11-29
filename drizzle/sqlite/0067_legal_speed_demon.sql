CREATE TABLE `seo_alert_configs` (
	`project_id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`webhook_url` text,
	`click_drop_threshold_pct` integer DEFAULT 25 NOT NULL,
	`alert_on_new_critical_issues` integer DEFAULT true NOT NULL,
	`alert_on_cwv_degradation` integer DEFAULT true NOT NULL,
	`updated_at` text DEFAULT (current_timestamp) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `seo_alert_configs_organization_idx` ON `seo_alert_configs` (`organization_id`);--> statement-breakpoint
CREATE TABLE `seo_alert_events` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`alert_type` text NOT NULL,
	`severity` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`webhook_delivered_at` text,
	`webhook_error` text,
	`acknowledged_at` text,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seo_alert_events_project_dedupe_idx` ON `seo_alert_events` (`project_id`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `seo_alert_events_project_created_idx` ON `seo_alert_events` (`project_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `seo_alert_events_organization_idx` ON `seo_alert_events` (`organization_id`);