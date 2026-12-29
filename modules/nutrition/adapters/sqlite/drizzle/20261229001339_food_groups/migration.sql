CREATE TABLE `nutrition_food_group_tag` (
	`food_id` text NOT NULL,
	`food_group_code` text NOT NULL,
	`in_group` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_food_group_tag_pk` PRIMARY KEY(`food_id`, `food_group_code`)
);
