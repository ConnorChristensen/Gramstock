-- A part says how many of its foods go in a bowl as a minimum and a maximum (E12). Every stored one keeps its
-- meaning: an optional part is 0 to its number, any other its number to its number.
UPDATE `recipes_template_part` SET
	`min_count` = CASE WHEN `optional` THEN 0 ELSE `pick_count` END,
	`max_count` = `pick_count`;
