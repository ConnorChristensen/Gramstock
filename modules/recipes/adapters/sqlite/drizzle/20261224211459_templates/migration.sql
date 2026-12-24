CREATE TABLE `recipes_template` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `recipes_template_choice` (
	`part_id` text NOT NULL,
	`food_id` text NOT NULL,
	`amount_each` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `recipes_template_choice_pk` PRIMARY KEY(`part_id`, `food_id`),
	CONSTRAINT `fk_recipes_template_choice_part_id_recipes_template_part_id_fk` FOREIGN KEY (`part_id`) REFERENCES `recipes_template_part`(`id`)
);
--> statement-breakpoint
CREATE TABLE `recipes_template_part` (
	`id` text PRIMARY KEY NOT NULL,
	`template_id` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`category_id` text,
	`name` text,
	`pick_count` integer NOT NULL,
	`amount_each` integer,
	`optional` integer NOT NULL,
	`instructions` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_recipes_template_part_template_id_recipes_template_id_fk` FOREIGN KEY (`template_id`) REFERENCES `recipes_template`(`id`)
);
--> statement-breakpoint
CREATE INDEX `recipes_template_part_by_template` ON `recipes_template_part` (`template_id`);