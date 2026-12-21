CREATE TABLE `stock_event` (
	`id` text PRIMARY KEY,
	`household_id` text,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_food_shelf_life` (
	`household_id` text NOT NULL,
	`food_id` text NOT NULL,
	`date_type` text,
	`sealed_days` integer,
	`opened_days` integer,
	`frozen_days` integer,
	`thawed_days` integer,
	`usually_frozen` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `stock_food_shelf_life_pk` PRIMARY KEY(`household_id`, `food_id`)
);
--> statement-breakpoint
CREATE TABLE `stock_household_settings` (
	`household_id` text PRIMARY KEY,
	`caution` text NOT NULL,
	`reminder_time` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_movement` (
	`household_id` text NOT NULL,
	`id` text NOT NULL,
	`package_id` text NOT NULL,
	`kind` text NOT NULL,
	`reverses_id` text,
	`amount` integer,
	`person_id` text,
	`occurred_at` text NOT NULL,
	`previous_date` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `stock_movement_pk` PRIMARY KEY(`household_id`, `id`),
	CONSTRAINT `fk_stock_movement_household_id_package_id_stock_package_household_id_id_fk` FOREIGN KEY (`household_id`,`package_id`) REFERENCES `stock_package`(`household_id`,`id`),
	CONSTRAINT `fk_stock_movement_household_id_reverses_id_stock_movement_household_id_id_fk` FOREIGN KEY (`household_id`,`reverses_id`) REFERENCES `stock_movement`(`household_id`,`id`)
);
--> statement-breakpoint
CREATE TABLE `stock_package` (
	`household_id` text NOT NULL,
	`id` text NOT NULL,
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
	`updated_at` text NOT NULL,
	CONSTRAINT `stock_package_pk` PRIMARY KEY(`household_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `stock_untracked_food` (
	`household_id` text NOT NULL,
	`food_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `stock_untracked_food_pk` PRIMARY KEY(`household_id`, `food_id`)
);
--> statement-breakpoint
CREATE INDEX `stock_event_by_household` ON `stock_event` (`household_id`,`id`);--> statement-breakpoint
CREATE INDEX `stock_event_by_time` ON `stock_event` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `stock_movement_by_package` ON `stock_movement` (`household_id`,`package_id`);--> statement-breakpoint
CREATE INDEX `stock_package_by_product` ON `stock_package` (`household_id`,`product_id`);