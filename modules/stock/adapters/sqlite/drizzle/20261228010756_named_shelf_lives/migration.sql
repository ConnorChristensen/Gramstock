CREATE TABLE `stock_shelf_life` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`only_for` text,
	`date_type` text NOT NULL,
	`sealed_days` integer,
	`opened_days` integer,
	`frozen_days` integer,
	`thawed_days` integer,
	`sealed_unit` text,
	`opened_unit` text,
	`frozen_unit` text,
	`thawed_unit` text,
	`usually_frozen` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `stock_food_shelf_life` ADD `shelf_life_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `stock_shelf_life_only_for` ON `stock_shelf_life` (`only_for`);