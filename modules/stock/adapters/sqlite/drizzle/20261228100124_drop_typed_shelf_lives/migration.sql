PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_stock_food_shelf_life` (
	`food_id` text PRIMARY KEY NOT NULL,
	`shelf_life_id` text,
	`date_type` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_stock_food_shelf_life_shelf_life_id_stock_shelf_life_id_fk` FOREIGN KEY (`shelf_life_id`) REFERENCES `stock_shelf_life`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_stock_food_shelf_life`(`food_id`, `shelf_life_id`, `date_type`, `created_at`, `updated_at`) SELECT `food_id`, `shelf_life_id`, `date_type`, `created_at`, `updated_at` FROM `stock_food_shelf_life`;--> statement-breakpoint
DROP TABLE `stock_food_shelf_life`;--> statement-breakpoint
ALTER TABLE `__new_stock_food_shelf_life` RENAME TO `stock_food_shelf_life`;--> statement-breakpoint
PRAGMA foreign_keys=ON;