CREATE TABLE `identity_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `identity_household` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`time_zone` text NOT NULL,
	`locale` text NOT NULL,
	`country` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `identity_person` (
	`id` text PRIMARY KEY,
	`user_id` text,
	`display_name` text NOT NULL,
	`colour` text NOT NULL,
	`role` text NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `identity_event_by_time` ON `identity_event` (`occurred_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `identity_person_by_user` ON `identity_person` (`user_id`);