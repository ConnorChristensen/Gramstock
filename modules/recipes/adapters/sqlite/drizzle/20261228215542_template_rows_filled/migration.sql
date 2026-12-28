-- E12: every food a part allowed becomes a row of its own, with the amount it had: the part's, or for a part of several
-- foods the food's. Choices had no order, so rows take the order their foods' IDs were made in. The category a part was
-- ticked from is dropped: reading it takes the food list, which this module's migrations don't.
INSERT INTO `recipes_template_row` (`part_id`, `food_id`, `position`, `amount_each`, `created_at`, `updated_at`)
SELECT c.`part_id`, c.`food_id`, ROW_NUMBER() OVER (PARTITION BY c.`part_id` ORDER BY c.`food_id`) - 1, COALESCE(c.`amount_each`, p.`amount_each`), c.`created_at`, c.`updated_at`
FROM `recipes_template_choice` c JOIN `recipes_template_part` p ON p.`id` = c.`part_id`;
--> statement-breakpoint
DELETE FROM `recipes_template_choice`;
