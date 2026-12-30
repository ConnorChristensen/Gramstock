CREATE TABLE `shopping_entry` (
	`id` text PRIMARY KEY,
	`food_id` text,
	`free_text` text,
	`amount` integer,
	`packages` integer,
	`origin` text NOT NULL,
	`added_by` text,
	`checked_at` text,
	`checked_by` text,
	`put_away_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shopping_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `shopping_event_by_time` ON `shopping_event` (`occurred_at`);