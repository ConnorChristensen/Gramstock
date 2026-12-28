CREATE TABLE `nutrition_cook` (
	`cook_id` text PRIMARY KEY,
	`weight_estimated` integer NOT NULL,
	`generic` text NOT NULL,
	`spreads` text NOT NULL,
	`assumed_density` text NOT NULL,
	`excluded_to_taste` text NOT NULL,
	`missing` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `nutrition_cook_group` (
	`cook_id` text NOT NULL,
	`food_group_id` text NOT NULL,
	`min` integer NOT NULL,
	`avg` integer NOT NULL,
	`max` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_cook_group_pk` PRIMARY KEY(`cook_id`, `food_group_id`),
	CONSTRAINT `fk_nutrition_cook_group_cook_id_nutrition_cook_cook_id_fk` FOREIGN KEY (`cook_id`) REFERENCES `nutrition_cook`(`cook_id`)
);
--> statement-breakpoint
CREATE TABLE `nutrition_cook_value` (
	`cook_id` text NOT NULL,
	`nutrient_code` text NOT NULL,
	`min` integer NOT NULL,
	`avg` integer NOT NULL,
	`max` integer NOT NULL,
	`partial` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_cook_value_pk` PRIMARY KEY(`cook_id`, `nutrient_code`),
	CONSTRAINT `fk_nutrition_cook_value_cook_id_nutrition_cook_cook_id_fk` FOREIGN KEY (`cook_id`) REFERENCES `nutrition_cook`(`cook_id`)
);
