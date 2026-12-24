CREATE TABLE `stock_shortfall` (
	`id` text PRIMARY KEY NOT NULL,
	`food_id` text NOT NULL,
	`amount` integer NOT NULL,
	`cook_id` text,
	`occurred_at` text NOT NULL,
	`resolved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `stock_movement` ADD `cook_id` text;--> statement-breakpoint
ALTER TABLE `stock_movement` ADD `previous_date_origin` text;--> statement-breakpoint
ALTER TABLE `stock_package` ADD `cook_id` text;--> statement-breakpoint
CREATE INDEX `stock_movement_by_cook` ON `stock_movement` (`cook_id`);--> statement-breakpoint
CREATE INDEX `stock_package_by_cook` ON `stock_package` (`cook_id`);--> statement-breakpoint
CREATE INDEX `stock_shortfall_by_food` ON `stock_shortfall` (`food_id`);--> statement-breakpoint
CREATE INDEX `stock_shortfall_by_cook` ON `stock_shortfall` (`cook_id`);