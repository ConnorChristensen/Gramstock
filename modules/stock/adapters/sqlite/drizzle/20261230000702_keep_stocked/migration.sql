CREATE TABLE `stock_keep_stocked` (
	`id` text PRIMARY KEY,
	`food_id` text NOT NULL,
	`min_amount` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_keep_stocked_by_food` ON `stock_keep_stocked` (`food_id`);