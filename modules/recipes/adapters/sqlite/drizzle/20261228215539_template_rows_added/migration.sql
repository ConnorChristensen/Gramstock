CREATE TABLE `recipes_template_row` (
	`part_id` text NOT NULL,
	`food_id` text NOT NULL,
	`position` integer NOT NULL,
	`amount_each` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `recipes_template_row_pk` PRIMARY KEY(`part_id`, `food_id`),
	CONSTRAINT `fk_recipes_template_row_part_id_recipes_template_part_id_fk` FOREIGN KEY (`part_id`) REFERENCES `recipes_template_part`(`id`)
);
--> statement-breakpoint
ALTER TABLE `recipes_template_choice` ADD `row_food_id` text;