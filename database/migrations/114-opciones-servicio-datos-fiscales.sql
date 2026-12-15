-- Ejecutar antes de desplegar el formulario de la SPEC 114.
-- Las opciones existentes conservan los datos fiscales pendientes de captura.
IF COL_LENGTH('dbo.servicio_opciones', 'product_key') IS NULL
BEGIN
    ALTER TABLE dbo.servicio_opciones ADD product_key varchar(20) NULL;
END;

IF COL_LENGTH('dbo.servicio_opciones', 'unit_key') IS NULL
BEGIN
    ALTER TABLE dbo.servicio_opciones ADD unit_key varchar(20) NULL;
END;

IF COL_LENGTH('dbo.servicio_opciones', 'tax_included') IS NULL
BEGIN
    ALTER TABLE dbo.servicio_opciones ADD tax_included bit NULL;
END;
