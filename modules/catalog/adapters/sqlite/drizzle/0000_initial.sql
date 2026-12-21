CREATE TABLE `catalog_barcode` (
	`household_id` text NOT NULL,
	`barcode` text NOT NULL,
	`product_id` text NOT NULL,
	`packages_per_scan` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`household_id`, `barcode`),
	FOREIGN KEY (`household_id`,`product_id`) REFERENCES `catalog_product`(`household_id`,`food_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `catalog_barcode_by_product` ON `catalog_barcode` (`household_id`,`product_id`);--> statement-breakpoint
CREATE TABLE `catalog_event` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `catalog_event_by_household` ON `catalog_event` (`household_id`,`id`);--> statement-breakpoint
CREATE INDEX `catalog_event_by_time` ON `catalog_event` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `catalog_food` (
	`household_id` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`measure` text NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`household_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_inheritance_choice` (
	`household_id` text NOT NULL,
	`food_id` text NOT NULL,
	`setting_key` text NOT NULL,
	`winning_category_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`household_id`, `food_id`, `setting_key`),
	FOREIGN KEY (`household_id`,`food_id`) REFERENCES `catalog_food`(`household_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`household_id`,`winning_category_id`) REFERENCES `catalog_food`(`household_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `catalog_membership` (
	`household_id` text NOT NULL,
	`category_id` text NOT NULL,
	`member_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`household_id`, `category_id`, `member_id`),
	FOREIGN KEY (`household_id`,`category_id`) REFERENCES `catalog_food`(`household_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`household_id`,`member_id`) REFERENCES `catalog_food`(`household_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `catalog_membership_by_member` ON `catalog_membership` (`household_id`,`member_id`);--> statement-breakpoint
CREATE TABLE `catalog_product` (
	`household_id` text NOT NULL,
	`food_id` text NOT NULL,
	`brand` text,
	`package_size` integer,
	`loose` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`household_id`, `food_id`),
	FOREIGN KEY (`household_id`,`food_id`) REFERENCES `catalog_food`(`household_id`,`id`) ON UPDATE no action ON DELETE no action
);
