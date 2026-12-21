CREATE TABLE `catalog_barcode` (
	`barcode` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`packages_per_scan` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_catalog_barcode_product_id_catalog_product_food_id_fk` FOREIGN KEY (`product_id`) REFERENCES `catalog_product`(`food_id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `catalog_food` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`measure` text NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `catalog_inheritance_choice` (
	`food_id` text NOT NULL,
	`setting_key` text NOT NULL,
	`winning_category_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_inheritance_choice_pk` PRIMARY KEY(`food_id`, `setting_key`),
	CONSTRAINT `fk_catalog_inheritance_choice_food_id_catalog_food_id_fk` FOREIGN KEY (`food_id`) REFERENCES `catalog_food`(`id`),
	CONSTRAINT `fk_catalog_inheritance_choice_winning_category_id_catalog_food_id_fk` FOREIGN KEY (`winning_category_id`) REFERENCES `catalog_food`(`id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_membership` (
	`category_id` text NOT NULL,
	`member_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_membership_pk` PRIMARY KEY(`category_id`, `member_id`),
	CONSTRAINT `fk_catalog_membership_category_id_catalog_food_id_fk` FOREIGN KEY (`category_id`) REFERENCES `catalog_food`(`id`),
	CONSTRAINT `fk_catalog_membership_member_id_catalog_food_id_fk` FOREIGN KEY (`member_id`) REFERENCES `catalog_food`(`id`)
);
--> statement-breakpoint
CREATE TABLE `catalog_product` (
	`food_id` text PRIMARY KEY NOT NULL,
	`brand` text,
	`package_size` integer,
	`loose` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_catalog_product_food_id_catalog_food_id_fk` FOREIGN KEY (`food_id`) REFERENCES `catalog_food`(`id`)
);
--> statement-breakpoint
CREATE INDEX `catalog_barcode_by_product` ON `catalog_barcode` (`product_id`);--> statement-breakpoint
CREATE INDEX `catalog_event_by_time` ON `catalog_event` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `catalog_membership_by_member` ON `catalog_membership` (`member_id`);