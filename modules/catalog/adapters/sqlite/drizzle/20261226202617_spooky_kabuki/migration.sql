CREATE TABLE `catalog_external_ref` (
	`id` text NOT NULL,
	`food_id` text NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`name_language` text,
	`source_categories` text,
	`fetched_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `catalog_external_ref_pk` PRIMARY KEY(`food_id`, `source`, `external_id`),
	CONSTRAINT `fk_catalog_external_ref_food_id_catalog_food_id_fk` FOREIGN KEY (`food_id`) REFERENCES `catalog_food`(`id`)
);
