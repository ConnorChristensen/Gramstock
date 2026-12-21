CREATE TABLE `catalog_barcode` (
	`household_id` text NOT NULL,
	`barcode` text NOT NULL,
	`product_id` text NOT NULL,
	`packages_per_scan` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_barcode_pk` PRIMARY KEY(`household_id`, `barcode`),
	CONSTRAINT `fk_catalog_barcode_household_id_product_id_catalog_product_household_id_food_id_fk` FOREIGN KEY (`household_id`,`product_id`) REFERENCES `catalog_product`(`household_id`,`food_id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_event` (
	`id` text PRIMARY KEY,
	`household_id` text,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `catalog_food` (
	`household_id` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`measure` text NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_food_pk` PRIMARY KEY(`household_id`, `id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_inheritance_choice` (
	`household_id` text NOT NULL,
	`food_id` text NOT NULL,
	`setting_key` text NOT NULL,
	`winning_category_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_inheritance_choice_pk` PRIMARY KEY(`household_id`, `food_id`, `setting_key`),
	CONSTRAINT `fk_catalog_inheritance_choice_household_id_food_id_catalog_food_household_id_id_fk` FOREIGN KEY (`household_id`,`food_id`) REFERENCES `catalog_food`(`household_id`,`id`),
	CONSTRAINT `fk_catalog_inheritance_choice_household_id_winning_category_id_catalog_food_household_id_id_fk` FOREIGN KEY (`household_id`,`winning_category_id`) REFERENCES `catalog_food`(`household_id`,`id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_membership` (
	`household_id` text NOT NULL,
	`category_id` text NOT NULL,
	`member_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_membership_pk` PRIMARY KEY(`household_id`, `category_id`, `member_id`),
	CONSTRAINT `fk_catalog_membership_household_id_category_id_catalog_food_household_id_id_fk` FOREIGN KEY (`household_id`,`category_id`) REFERENCES `catalog_food`(`household_id`,`id`),
	CONSTRAINT `fk_catalog_membership_household_id_member_id_catalog_food_household_id_id_fk` FOREIGN KEY (`household_id`,`member_id`) REFERENCES `catalog_food`(`household_id`,`id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_product` (
	`household_id` text NOT NULL,
	`food_id` text NOT NULL,
	`brand` text,
	`package_size` integer,
	`loose` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_product_pk` PRIMARY KEY(`household_id`, `food_id`),
	CONSTRAINT `fk_catalog_product_household_id_food_id_catalog_food_household_id_id_fk` FOREIGN KEY (`household_id`,`food_id`) REFERENCES `catalog_food`(`household_id`,`id`)
);
--> statement-breakpoint
CREATE INDEX `catalog_barcode_by_product` ON `catalog_barcode` (`household_id`,`product_id`);--> statement-breakpoint
CREATE INDEX `catalog_event_by_household` ON `catalog_event` (`household_id`,`id`);--> statement-breakpoint
CREATE INDEX `catalog_event_by_time` ON `catalog_event` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `catalog_membership_by_member` ON `catalog_membership` (`household_id`,`member_id`);