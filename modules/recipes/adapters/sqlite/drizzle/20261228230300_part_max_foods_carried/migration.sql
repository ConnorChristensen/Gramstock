-- A part's maximum can be left out (E12), so it moves to a column that may be empty. Every stored one keeps its number.
UPDATE `recipes_template_part` SET `max_foods` = `max_count`;
