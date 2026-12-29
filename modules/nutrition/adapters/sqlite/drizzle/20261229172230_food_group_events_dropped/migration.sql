-- Kept events of a type the contract no longer has would fail to be read back (ERD section 12).
DELETE FROM `nutrition_event` WHERE `type` = 'nutrition.food_group.changed';
