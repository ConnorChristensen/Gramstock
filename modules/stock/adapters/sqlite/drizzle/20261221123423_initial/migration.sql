CREATE TABLE `stock_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_food_shelf_life` (
	`food_id` text PRIMARY KEY NOT NULL,
	`date_type` text,
	`sealed_days` integer,
	`opened_days` integer,
	`frozen_days` integer,
	`thawed_days` integer,
	`usually_frozen` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_household_settings` (
	`id` integer PRIMARY KEY,
	`caution` text NOT NULL,
	`reminder_time` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "stock_household_settings_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `stock_movement` (
	`id` text PRIMARY KEY NOT NULL,
	`package_id` text NOT NULL,
	`kind` text NOT NULL,
	`reverses_id` text,
	`amount` integer,
	`person_id` text,
	`occurred_at` text NOT NULL,
	`previous_date` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_stock_movement_package_id_stock_package_id_fk` FOREIGN KEY (`package_id`) REFERENCES `stock_package`(`id`),
	CONSTRAINT `fk_stock_movement_reverses_id_stock_movement_id_fk` FOREIGN KEY (`reverses_id`) REFERENCES `stock_movement`(`id`)
);
--> statement-breakpoint
CREATE TABLE `stock_package` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`size` integer NOT NULL,
	`remaining` integer NOT NULL,
	`opened_at` text,
	`frozen` integer NOT NULL,
	`frozen_at` text,
	`thawed_at` text,
	`date` text,
	`date_origin` text NOT NULL,
	`added_via` text NOT NULL,
	`removed_at` text,
	`removed_as` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_untracked_food` (
	`food_id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `stock_event_by_time` ON `stock_event` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `stock_movement_by_package` ON `stock_movement` (`package_id`);--> statement-breakpoint
CREATE INDEX `stock_package_by_product` ON `stock_package` (`product_id`);