ALTER TABLE `catalog_food` ADD `special` text;--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_food_special` ON `catalog_food` (`special`);