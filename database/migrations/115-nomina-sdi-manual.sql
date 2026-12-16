-- Ejecutar antes de desplegar la aplicación de la SPEC 115.
-- Las filas existentes conservan NULL en las nuevas columnas.
SET XACT_ABORT ON;
BEGIN TRANSACTION;

ALTER TABLE [RH].[employee_sbc]
    ADD [sdi_manual] decimal(12,2) NULL
        CONSTRAINT [CK_employee_sbc_sdi_manual] CHECK ([sdi_manual] IS NULL OR [sdi_manual] > 0);

ALTER TABLE [RH].[employee_sbc_log]
    ADD [sdi_manual_anterior] decimal(12,2) NULL,
        [sdi_manual_nuevo] decimal(12,2) NULL;

ALTER TABLE [payroll].[period_employee_sdi]
    DROP CONSTRAINT [CK_period_employee_sdi_origen], [CK_period_employee_sdi_estado];

ALTER TABLE [payroll].[period_employee_sdi] WITH CHECK ADD
    CONSTRAINT [CK_period_employee_sdi_origen] CHECK ([origen] IN ('procesamiento', 'timbrado', 'manual')),
    CONSTRAINT [CK_period_employee_sdi_estado] CHECK (
        ([origen] IN ('procesamiento', 'timbrado') AND (([estado] = 'E' AND [motivo] IS NOT NULL AND LEN(LTRIM(RTRIM([motivo]))) > 0
            AND [salario_diario_integrado] IS NULL)
        OR ([estado] = 'C' AND [motivo] IS NULL
            AND [salario_diario_fiscal] IS NOT NULL AND [salario_diario_fiscal] > 0
            AND [fecha_ingreso] IS NOT NULL AND [fecha_referencia] IS NOT NULL
            AND [fecha_ingreso] <= [fecha_referencia]
            AND [antiguedad_anios] IS NOT NULL AND [antiguedad_anios] >= 0
            AND [dias_vacaciones] IS NOT NULL AND [dias_vacaciones] > 0
            AND [dias_aguinaldo] IS NOT NULL AND [dias_aguinaldo] > 0
            AND [porcentaje_prima_vacacional] IS NOT NULL AND [porcentaje_prima_vacacional] >= 0
            AND [factor_integracion] IS NOT NULL AND [factor_integracion] >= 1
            AND [salario_diario_integrado] IS NOT NULL AND [salario_diario_integrado] > 0)))
        OR ([origen] = 'manual' AND [estado] = 'C' AND [motivo] IS NULL
            AND [fecha_referencia] IS NOT NULL
            AND [antiguedad_anios] IS NULL AND [dias_vacaciones] IS NULL
            AND [dias_aguinaldo] IS NULL AND [porcentaje_prima_vacacional] IS NULL
            AND [factor_integracion] IS NULL
            AND [salario_diario_integrado] IS NOT NULL AND [salario_diario_integrado] > 0));

COMMIT TRANSACTION;
