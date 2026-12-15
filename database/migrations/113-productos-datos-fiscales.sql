-- Ejecutar antes de desplegar el formulario de la SPEC 113.
-- Los productos existentes conservan los datos fiscales pendientes de captura.
IF COL_LENGTH('inventory.Products', 'product_key') IS NULL
BEGIN
    ALTER TABLE inventory.Products ADD product_key varchar(20) NULL;
END;

IF COL_LENGTH('inventory.Products', 'unit_key') IS NULL
BEGIN
    ALTER TABLE inventory.Products ADD unit_key varchar(20) NULL;
END;

IF COL_LENGTH('inventory.Products', 'tax_included') IS NULL
BEGIN
    ALTER TABLE inventory.Products ADD tax_included bit NULL;
END;
