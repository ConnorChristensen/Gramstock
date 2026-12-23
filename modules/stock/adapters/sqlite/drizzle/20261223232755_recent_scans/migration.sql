CREATE TABLE `stock_unknown_scan` (
	`id` text PRIMARY KEY NOT NULL,
	`barcode` text NOT NULL,
	`person_id` text,
	`occurred_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `stock_movement_by_time` ON `stock_movement` (`occurred_at`);