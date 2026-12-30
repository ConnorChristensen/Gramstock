CREATE TABLE `ai_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_household_settings` (
	`id` integer PRIMARY KEY,
	`enabled` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_event_by_time` ON `ai_event` (`occurred_at`);