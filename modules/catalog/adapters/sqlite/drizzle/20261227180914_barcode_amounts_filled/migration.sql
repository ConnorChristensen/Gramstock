-- A packaged product's barcode says how much one package holds (B3). One made without an amount gets the product's package
-- size, which a scan of it added anyway. A loose product's stays without one (B4), as does a product with no size.
UPDATE `catalog_barcode` SET `amount` = (
	SELECT `package_size` FROM `catalog_product`
	WHERE `catalog_product`.`food_id` = `catalog_barcode`.`product_id` AND `catalog_product`.`loose` = 0
) WHERE `amount` IS NULL;
