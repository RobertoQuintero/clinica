-- Ejecutar en CentroPodologico antes de desplegar la coordinación de la SPEC 111.
-- Una reserva solo se libera cuando el intento termina en CANCELLED o FAILED.
IF OBJECT_ID(N'BILLING.treatment_invoice_attempts', N'U') IS NULL
BEGIN
    CREATE TABLE BILLING.treatment_invoice_attempts (
        attempt_id uniqueidentifier NOT NULL,
        id_empresa int NOT NULL,
        id_tratamiento int NOT NULL,
        id_tratamiento_pago_tipo smallint NOT NULL,
        org_uid nvarchar(255) NOT NULL,
        mode varchar(10) NOT NULL,
        state varchar(32) NOT NULL,
        reservation_active bit NOT NULL,
        provider_reference nvarchar(255) NOT NULL,
        facturapi_id nvarchar(255) NULL,
        uuid_cfdi nvarchar(255) NULL,
        total decimal(18, 6) NOT NULL,
        payment_form nvarchar(255) NOT NULL,
        created_at datetime2 NOT NULL,
        updated_at datetime2 NOT NULL,
        CONSTRAINT PK_treatment_invoice_attempts PRIMARY KEY (attempt_id),
        CONSTRAINT CK_treatment_invoice_attempts_state CHECK (
            (reservation_active = 1 AND state IN ('PREPARED', 'ISSUING', 'UNCERTAIN', 'ISSUED', 'CANCELLATION_PENDING'))
            OR (reservation_active = 0 AND state IN ('CANCELLED', 'FAILED'))
        ),
        CONSTRAINT FK_treatment_invoice_attempts_treatment FOREIGN KEY (id_tratamiento)
            REFERENCES dbo.Tratamiento_onicomicosis (id_tratamiento),
        CONSTRAINT FK_treatment_invoice_attempts_type FOREIGN KEY (id_tratamiento_pago_tipo)
            REFERENCES dbo.Tratamiento_pagos_tipos (id_tratamiento_pago_tipo)
    );

    CREATE UNIQUE INDEX UX_treatment_invoice_attempts_active
        ON BILLING.treatment_invoice_attempts (id_tratamiento, id_tratamiento_pago_tipo)
        WHERE reservation_active = 1;
END;

IF OBJECT_ID(N'BILLING.treatment_invoice_attempt_payments', N'U') IS NULL
BEGIN
    CREATE TABLE BILLING.treatment_invoice_attempt_payments (
        attempt_id uniqueidentifier NOT NULL,
        id_tratamiento_pago int NOT NULL,
        total decimal(18, 6) NOT NULL,
        idMetodoPago int NULL,
        referencia varchar(250) NULL,
        CONSTRAINT PK_treatment_invoice_attempt_payments PRIMARY KEY (attempt_id, id_tratamiento_pago),
        CONSTRAINT FK_treatment_invoice_attempt_payments_attempt FOREIGN KEY (attempt_id)
            REFERENCES BILLING.treatment_invoice_attempts (attempt_id),
        CONSTRAINT FK_treatment_invoice_attempt_payments_payment FOREIGN KEY (id_tratamiento_pago)
            REFERENCES dbo.Tratamiento_onicomicosis_pagos (id_tratamiento_pago)
    );
END;
