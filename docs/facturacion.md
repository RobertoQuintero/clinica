# Billing / electronic invoicing (Facturapi)

- `app/dashboard/facturacion/` manages organizations (`BILLING.organizations`) for electronic
  invoicing via [Facturapi](https://www.facturapi.io). Ported from a standalone project
  (`factura`) across specs 28-31; spec 28 covers only the schema, shared infra, and the
  organizations listing + General tab. As of spec 34 the module has six tabs (General,
  Clientes, Productos, Facturas, Personalizar, Por facturar) under
  `app/dashboard/facturacion/[id]/`, each with its own `page.tsx`/`actions.ts`/`componentes/`,
  same convention as `empleados/[id]/documentos/`.
- Tenant scope: every read/write filters by `id_empresa` from the JWT, **not** by
  `id_sucursal`. A Facturapi organization is a fiscal entity of the whole company — the CSD
  certificate and folio series are per organization, not per branch. Don't "fix" this by
  adding an `id_sucursal` filter later.
- **RFC and country are shared across every organization in the account, not unique per
  organization.** Facturapi v2 (the only version still live — v1 was retired in April 2023)
  rejects `tax_id` and `address.country` on both `organizations.create` and
  `organizations.updateLegal`; they're fixed to the RFC/country of the account that owns the
  `FACTURAPI_USER_KEY`. An "organization" here is closer to a sub-brand of one legal entity
  than an independent taxpayer. `CreateOrganizationSchema` doesn't collect either field; the
  UI shows them read-only, sourced from Facturapi's response, never from user input.
- `createOrganization` is necessarily two Facturapi calls, not one: `organizations.create`
  accepts only `{ name }` in v2 (nesting the payload under `legal`, like the original project
  did, fails outright — `"El campo legal no está permitido"`); the rest of the legal data is
  set right after with `organizations.updateLegal`. If that second call throws, the action
  deletes the just-created organization to avoid leaving one behind in Facturapi with no
  local row and no legal data.
- Access: `/dashboard/facturacion` is gated to `id_role` 1 and 4 in `proxy.ts` (same criterion
  as `/dashboard/usuarios` and `/dashboard/empleados`); every server action also opens with
  `requireBillingAccess()` (`lib/auth/session.ts`) since the `proxy.ts` matcher doesn't cover
  `/api/*` routes that later specs may add.

## Tabs of an organization

`app/dashboard/facturacion/[id]/layout.tsx` renders the Live-mode banner and `OrgTabs`
(the tab strip) around whichever tab is active; each tab is its own route with its own
`actions.ts`:

| Tab | Route | `actions.ts` | Added in |
|---|---|---|---|
| General | `[id]/general` | `app/dashboard/facturacion/actions.ts` (shared with the listing) | spec 28 |
| Clientes | `[id]/customers` | `[id]/customers/actions.ts` | spec 29 |
| Productos | `[id]/products` | `[id]/products/actions.ts` | spec 29 |
| Facturas | `[id]/invoices` | `[id]/invoices/actions.ts` | spec 30 |
| Personalizar | `[id]/customize` | `[id]/customize/actions.ts` | spec 31 |
| Por facturar | `[id]/pending` | `[id]/pending/actions.ts` | spec 34 |

Clientes, Productos, Facturas and Por facturar call Facturapi through
`getOrgClient(uid, idEmpresa)` (domain calls, mode-aware). General **and** Personalizar use
`getRootClient()` instead — see `getOrgClient` contract below for why Personalizar is there
and not with the other three.

### Personalizar (spec 31)

- **Uses `getRootClient()`, not `getOrgClient()`.** The spec's plan called for
  `getOrgClient(uid, id_empresa)` (like customers/products/invoices), but Facturapi
  rejects `uploadLogo`, `updateCustomization`, `updateDefaultSeries`,
  `updateSeriesGroup` and `listSeriesGroup` with `"Esta operación requiere una API key
  de producción"` when called with an organization-scoped key (test or live) — they're
  account-administration endpoints, same class as the CSD and API-key calls in
  `app/dashboard/facturacion/actions.ts`, which already use `getRootClient()`.
  `[id]/customize/actions.ts` validates tenant ownership itself
  (`assertOwnedOrganization`, duplicated from the same pattern in
  `app/dashboard/facturacion/actions.ts`) since `getRootClient()` doesn't do that check.
- Logo: `uploadOrganizationLogo(formData)` sends the file straight to
  `organizations.uploadLogo` — Facturapi hosts it, not Cloudinary (it's Facturapi that
  prints the PDF, so routing the file through `app/api/upload` would just add a hop where
  the logo could end up out of sync). The file is validated by `UploadLogoSchema`
  (`lib/billing/schemas.ts`) — extension, 2 MB max, and real PNG/JPEG magic bytes — the
  same shape of check as `UploadCertificateSchema`'s DER signature check for the CSD.
  The preview uses `next/image`, so Facturapi's asset host is allowed in
  `next.config.ts`'s `images.remotePatterns`: `logo_url` actually resolves to a Google
  Cloud Storage bucket (`storage.googleapis.com/cdn.facturapi.io/organization/<uid>/logo.<ext>`),
  not to `cdn.facturapi.io` directly — confirmed against a real upload. The pattern
  restricts `pathname` to that bucket, not all of `storage.googleapis.com`.
- Appearance and series: `updateOrganizationCustomization(orgId, input)` validates via
  `OrganizationCustomizationSchema` (hex color, alphanumeric series, positive integer
  folio) and chains up to three Facturapi calls depending on what changed —
  `updateCustomization` (color + `pdf_extra`), `updateDefaultSeries` (only if the series
  changed), `updateSeriesGroup` (only if the folio changed, writing `next_folio` or
  `next_folio_test` depending on which mode — test/live — the organization is currently
  in). `getInvoiceSeriesFolio` is a read-only helper (no `audit_log` entry) used by the
  page to show the current folio next to the input, so a blind edit doesn't create a gap
  in the numbering unnoticed.
- Scope: customization is per organization, not per branch (same `id_empresa`-only filter
  as the rest of the module — see Tenant scope above) and there's no PDF preview before
  saving; the next real invoice is how a change gets confirmed.

### Por facturar (spec 34)

- Links clinical billing (`dbo.consultas`, `dbo.pagos`, `dbo.Tratamiento_onicomicosis*`) to
  Facturapi: lists fully-paid, not-yet-invoiced charges from consultas and treatments, and
  stamps them as single-concept, single-CFDI invoices. Sales (`dbo.Ventas`) are explicitly
  out of scope — a later spec reuses the same mechanism for them.
- **One CFDI per operation, always `PUE`, always one concept.** A consulta's `costo_total`
  is one operation; a treatment's revisión (`id_tratamiento_pago_tipo = 1`) and its
  tratamiento (`= 2`) are two independent operations, each billable once the sum of its
  active payments reaches its expected total. No expected amount is hardcoded anywhere —
  they're read from `consultas.costo_total` and `dbo.Tratamiento_pagos_tipos.total`.
- `BILLING.organizations.default_product_id` (nullable `NVARCHAR(50)`, added by this spec)
  stores the Facturapi product `id` used as the single line item's concept for every invoice
  emitted from this tab. Set from Personalizar (`setDefaultProductAction`, using
  `getOrgClient` — listing an organization's own products is a domain call, unlike the rest
  of that tab). While it's `NULL` the tab shows a notice and
  `createBillableInvoiceAction` refuses to call Facturapi at all.
- `lib/billing/billableOperations.ts` holds all the SQL, because both this tab and
  `[id]/invoices/actions.ts` (to reverse the stamp on cancellation) need it:
  - `listBillableOperations(filters)` — a three-way `UNION ALL` (consulta, revisión,
    tratamiento), scoped by `id_empresa` and the active `id_sucursal` (from
    `SucursalContext`, passed explicitly by the client, same pattern as
    `getSaleProducts(id_sucursal)` in `ventas/actions.ts` — not validated against the
    user's allowed branches, same as the rest of the repo).
  - `resolveBillableOperation(source, sourceId, idEmpresa, idSucursal)` — recalculates an
    operation from scratch right before stamping (never trusts the list's numbers): sum of
    active payments, the payment form of the largest one, `null` if it's no longer billable
    (underpaid, canceled, or already invoiced by someone else in the meantime). This is what
    closes the window between rendering the list and clicking "Facturar".
  - `markOperationInvoiced(tx, ...)` / `clearInvoiceStamp(tx, uuid)` — stamp and revert
    `facturado`/`uuid_cfdi` on the payment rows, always inside the same `db.transaction` as
    the matching `audit_log` entry (`invoice.create` on stamp, `invoice.cancel` on revert).
- **Table name note:** the spec 34 document refers to the treatment payment-type catalog as
  `dbo.Tratamiento_onicomicosis_pagos_tipos`. The real table (already in use by
  `app/dashboard/tratamientos/actions.ts`) is `dbo.Tratamiento_pagos_tipos` —
  `billableOperations.ts` uses the real name.
- The invoice's single line: `product: default_product_id`, `quantity: 1`, `price` = the
  recalculated total, `description` = the form's (pre-filled per origin — "Consulta
  podológica" / "Revisión de especialista" / "Tratamiento de onicomicosis" — but editable),
  `payment_form` = the SAT `clave` of the largest payment (`dbo.MetodosPagos.clave`),
  `payment_method: "PUE"`, `use` from the form (`D01` default).
- `[id]/componentes/CustomerFormModal.tsx` is the customer form **moved** out of
  `customers/componentes/` (it was never coupled to that tab — only `orgId`/`customer`/
  callbacks) so `BillableInvoiceModal.tsx` can reuse it for "new client without leaving the
  modal" instead of duplicating it.
- `invoice.create`/`invoice.cancel` are reused as-is — no new `audit_log` action was added;
  `source`/`source_id` travel in `invoice.create`'s `detail` (see catalog below).

### Treatment payment protection (spec 111)

- Apply `database/migrations/111-treatment-invoice-attempts.sql` before deploying the
  application. `BILLING.treatment_invoice_attempts` persists each attempt and
  `BILLING.treatment_invoice_attempt_payments` its payment snapshot. A reservation is
  unique per treatment and payment type, regardless of issuer or Test/Live mode.
  `lib/billing/treatmentInvoiceAttempts.ts` coordinates reservations and payment writers
  in SQL transactions; provider calls happen outside those transactions.
- Before stamping, the action reserves the group and captures its active payments, total
  and payment form. Creation, editing and deletion of payments in that group respect the
  reservation. Inactive payments and historical payments with `facturado = 1` or a
  nonempty `uuid_cfdi` cannot be edited or deleted even without an attempt record. The
  treatment payment controls show the reason when editing or deletion is blocked.
- `PREPARED`, `ISSUING`, `UNCERTAIN`, `ISSUED` and `CANCELLATION_PENDING` retain the
  reservation. Only `FAILED` with definitive evidence that no invoice was issued, or
  `CANCELLED` after confirmed cancellation, releases it. Timeouts and inconclusive provider
  responses do not release it. The currently recognized definitive issuance rejection is
  a Facturapi HTTP 400 with `invoice_stamping_validation_error`; other errors are treated
  conservatively as uncertain. Inline invoice prices include tax so the invoice total
  matches the captured payment total.
- Por facturar displays pending attempts and offers a result query using the original
  issuer, mode and provider reference; it does not issue a replacement invoice. When the
  result cannot be established, keep the reservation and investigate with provider
  evidence; do not release it merely because time has elapsed. Cancellation pending or
  failing likewise keeps payments blocked. A `PREPARED` attempt is displayed as blocked
  but has no result-query action; recovery of an interrupted preparation requires
  investigation and is not automated.
- Test evidence and reproduction steps are in `tests/spec111-procedimiento.md`. Real
  Test stamping, concurrent requests and confirmed cancellation were exercised; lost
  responses and local persistence failures were simulated, and recovery after a process
  exit was checked independently. A real network interruption, application-server restart
  and actual pending provider response remain unverified. Attempt
  `2c54daef-dafb-4adf-abe6-9649e716cebf` remains uncertain in the test environment.

## Payroll issuer (spec 72)

The organization that stamps the company's payroll CFDI (Nómina 1.2) is a local flag on
`BILLING.organizations`, set from a section of the General tab. Nothing here is sent to
Facturapi: the data is local-only and the stamping spec will copy it onto each payroll receipt.

- **Columns** (DDL in `queries.txt`, after the spec 34 block):

  | Column | Type | XML attribute |
  |---|---|---|
  | `registro_patronal` | `varchar(11) NULL` | `Nomina12:Emisor/@RegistroPatronal` |
  | `riesgo_puesto` | `varchar(2) NULL` | `Nomina12:Receptor/@RiesgoPuesto` (c_RiesgoPuesto `1`–`5`; `99` is excluded) |
  | `curp_emisor` | `varchar(18) NULL` | `Nomina12:Emisor/@Curp`, individuals only |
  | `is_payroll_issuer` | `bit NOT NULL DEFAULT 0` | — |

  `riesgo_puesto` lives on the organization, not on the employee (it is defined per employer
  registration); the stamping spec copies it into each receiver node.
- **Database guarantees.** `CK_organizations_registro_patronal` (exactly 11 chars, `A-Z0-9`),
  `CK_organizations_riesgo_puesto` (`'1'`–`'5'`), `CK_organizations_curp_emisor` (CURP
  layout) and `CK_organizations_payroll_issuer_completo` (`is_payroll_issuer = 1` requires
  `registro_patronal` and `riesgo_puesto`, so not even a manual `UPDATE` can activate an
  incomplete organization). The filtered unique index `UX_organizations_payroll_issuer`
  (`id_empresa` `WHERE is_payroll_issuer = 1`) allows at most one active issuer per company,
  even if two users activate at the same time.
- **The CURP is not enforced by the database.** Whether it is required depends on the RFC,
  and the local `tax_id` copy can be stale. That rule lives in `lib/billing/payrollIssuer.ts`
  and in the actions.
- **Where the RFC comes from.** An individual is an RFC of 13 characters (a company has 12).
  Both `updatePayrollIssuerData` (when the organization is active) and `setPayrollIssuer`
  read it live from `getRootClient().organizations.retrieve(uid)` → `legal.tax_id`, not from
  `BILLING.organizations.tax_id` — Facturapi is the system of record for the RFC (it is
  derived from the CSD, spec 33).
- **Pure rules.** `lib/billing/payrollIssuer.ts` (importable from client and server):
  `EMPLOYER_REGISTRATION_PATTERN`, `isIndividualTaxId`, `getRequiredPayrollIssuerFields`,
  `getPayrollIssuerIssues` (`[]` = can be activated) and `getPayrollIssuerWarnings`.
  `CURP_PATTERN` is reused from `lib/payroll/payrollStampingReadiness.ts` (spec 71) and
  `SAT_JOB_RISK_CLASSES` lives in `lib/payroll/satCatalogs.ts`. `PayrollIssuerSchema`
  (`lib/billing/schemas.ts`) uppercases and strips spaces, and validates formats whenever a
  field has a value; mandatory-ness is applied afterwards with `getPayrollIssuerIssues`.
- **Actions** (`app/dashboard/facturacion/actions.ts`, repository functions take the
  transaction client first, like the rest of `organizationsRepository.ts`):
  - `updatePayrollIssuerData(orgId, input)` — saves the three fields; if the organization is
    active it refuses to leave a mandatory field empty. Audit: `org.update_payroll_issuer`.
  - `setPayrollIssuer(orgId, active)` — activating requires complete data; inside one
    `db.transaction()` it deactivates the company's previous issuer, activates this one and
    writes the audit entry. `detail` is `{ active, deactivated_uid }`. Deactivating leaves
    the company with no payroll issuer on purpose (e.g. a change of legal entity).
  - `deleteOrganization` refuses the active issuer (`"Es la organización que timbra nómina;
    desactívala primero"`) **before** calling Facturapi.
  - `getOrganizationDetail` returns `payrollIssuer` and `currentPayrollIssuerName` (the local
    `name` of the active issuer when it is a different organization — used by the replace
    confirmation).
- **Not blocking.** A missing CSD or Test mode only shows a warning ("Sin CSD", "En modo
  Test"); the stamping spec decides what it requires at stamp time.
- **UI.** `[id]/general/componentes/OrganizationPayrollIssuerSection.tsx` sits between the
  legal and certificate sections; the listing shows a "Timbra nómina" badge
  (`OrganizationRow.tsx`) fed by `getPayrollIssuerUid` in `facturacion/page.tsx`.
- **Out of scope here:** stamping, receipts, `RfcPatronOrigen`/`EntidadSNCF`, several
  employer registrations per organization, IMSS contributions, and showing the active issuer
  inside the payroll module.

## API key lifecycle

- Every organization has a **test key** (always present after creation) and an optional
  **live key**, both minted by Facturapi and stored encrypted in `BILLING.organizations`
  (`test_key` / `live_key`). Neither is ever readable in full after being stored — Facturapi
  itself doesn't let you re-read an issued key, only renew it, so "fetch on demand" isn't an
  option.
- `renewTestApiKey` / `renewLiveApiKey` (`app/dashboard/facturacion/actions.ts`) call
  Facturapi, persist the new key encrypted, and return only `{ first_12 }` — the UI never
  receives, stores, or renders the full key. `getOrganizationKey` (`organizationsRepository.ts`)
  is the only function in the codebase that decrypts one, and it stays inside `lib/billing/`.
- Revoking a live key (`deleteLiveApiKey`) identifies whether the revoked key is the one we
  have stored by comparing `first_12` (read from Facturapi's key list *before* deleting)
  against the locally decrypted key, and clears the column whenever they match — not only
  when no live keys remain. The original project only cleared the column when the account had
  zero live keys left, which could leave a dead key referenced locally after revoking one of
  several.
- Uploading a CSD certificate (`uploadCertificate`) sends the `.cer`/`.key` files and password
  straight to Facturapi and discards the password immediately: it is never persisted, logged,
  or written to `audit_log`. The certificate itself isn't stored locally either — Facturapi
  remains the system of record; `organizations.retrieve` reports `certificate.has_certificate`
  and `certificate.expires_at`.

## Encryption format and rotation

- `lib/billing/crypto.ts` — AES-256-GCM via Node's `crypto`, no extra dependency. Stored
  format: `v1:<iv_base64>:<tag_base64>:<cipher_base64>`, IV is 12 random bytes per encryption.
- The version prefix (`v1:`) exists so a future re-encryption scheme can coexist with rows
  encrypted under the current one; spec 28 does not implement that mass re-encryption, only
  the prefix that would make it possible later.
- `BILLING_ENCRYPTION_KEY` (32 random bytes, base64) is read lazily on first use, like
  `getRootClient()` — a missing env var only breaks the billing module, not the whole app's
  boot. Losing this key makes stored keys unrecoverable: the test key can be regenerated via
  `renewTestApiKey`, but a lost live key can only be replaced by renewing it in Facturapi
  (invalidating the old one). Back it up alongside DB credentials.

## `audit_log` catalog

`BILLING.audit_log` is append-only (by convention, not by DB permission — see spec 28 Risks)
and not read from any UI yet. Complete `action` catalog as of spec 72 (unchanged between
spec 31 and spec 72 except for the payroll issuer actions; spec 34 — Por facturar reuses `invoice.create`/`invoice.cancel` rather than adding new
actions; it records `source`/`source_id` in `detail` instead), and which `actions.ts` writes
each one:

| Action | Written by | `actions.ts` |
|---|---|---|
| `org.create` | `createOrganization` | `app/dashboard/facturacion/actions.ts` |
| `org.update_legal` | `updateOrganizationLegal` | `app/dashboard/facturacion/actions.ts` |
| `org.delete` | `deleteOrganization` | `app/dashboard/facturacion/actions.ts` |
| `cert.upload` | `uploadCertificate` | `app/dashboard/facturacion/actions.ts` |
| `cert.delete` | `deleteCertificate` | `app/dashboard/facturacion/actions.ts` |
| `key.renew_test` | `renewTestApiKey` | `app/dashboard/facturacion/actions.ts` |
| `key.renew_live` | `renewLiveApiKey` | `app/dashboard/facturacion/actions.ts` |
| `key.revoke_live` | `deleteLiveApiKey` | `app/dashboard/facturacion/actions.ts` |
| `customer.create` | `createCustomerAction` | `[id]/customers/actions.ts` |
| `customer.update` | `updateCustomerAction` | `[id]/customers/actions.ts` |
| `product.create` | `createProductAction` | `[id]/products/actions.ts` |
| `product.update` | `updateProductAction` | `[id]/products/actions.ts` |
| `mode.set_live` | `setOrgMode` | `app/dashboard/facturacion/actions.ts` |
| `mode.set_test` | `setOrgMode` | `app/dashboard/facturacion/actions.ts` |
| `invoice.create` | `createInvoiceAction`; also `createBillableInvoiceAction` (spec 34, `detail` carries `source`/`source_id`) | `[id]/invoices/actions.ts`; `[id]/pending/actions.ts` |
| `invoice.cancel` | `cancelInvoiceAction` (also reverts the Por facturar stamp, spec 34) | `[id]/invoices/actions.ts` |
| `invoice.email` | `sendInvoiceByEmailAction` | `[id]/invoices/actions.ts` |
| `invoice.pdf` | PDF route handler (`app/api/facturacion/organizations/[orgId]/invoices/[invoiceId]/pdf`) | — |
| `org.upload_logo` | `uploadOrganizationLogo` | `[id]/customize/actions.ts` |
| `org.update_customization` | `updateOrganizationCustomization`; also `setDefaultProductAction` (spec 34) | `[id]/customize/actions.ts` |
| `org.update_payroll_issuer` | `updatePayrollIssuerData` (spec 72) | `app/dashboard/facturacion/actions.ts` |
| `org.set_payroll_issuer` | `setPayrollIssuer` (spec 72, `detail` = `{ active, deactivated_uid }`) | `app/dashboard/facturacion/actions.ts` |
| `payroll_receipt.stamp` | `stampPayrollReceipt` (spec 98, `completePayrollReceipt`; `detail` = `{ id_period, id_empleado, facturapi_id, folio }`) | `app/dashboard/nomina/procesar/actions.ts` (via `lib/payroll/cfdi/payrollCfdiRepository.ts`) |
| `payroll_receipt.cancel` | `cancelPayrollReceipt`/`refreshPayrollCancellationStatus` (spec 99, `completePayrollCancellation`; written once, when the row reaches `'C'`; `detail` = `{ id_period, id_empleado, facturapi_id, folio, motivo }`) | `app/dashboard/nomina/procesar/actions.ts` (via `lib/payroll/cfdi/payrollCfdiRepository.ts`) |
| `payroll_receipt.reconcile` | Manual historical review and evidence (spec 104) | `app/dashboard/nomina/procesar/actions.ts` |
| `payroll_receipt.stamp_conflict` | Confirmed invoice could not be associated with the expected local row and attempt; records its UUID and Facturapi ID outside the failed transaction (spec 104) | `app/dashboard/nomina/procesar/actions.ts` |

`detail` must never contain key material or the CSD password. The catalog is complete as
of spec 104 — a future spec that adds a new mutation should extend
`BillingAuditAction` (`lib/billing/organizationsRepository.ts`) and this table together.

## `getOrgClient` contract

- `lib/billing/facturapiClient.ts` exposes `getRootClient()` (platform key,
  account-level operations — everything in spec 28's `actions.ts` uses this one, since
  managing organizations is an account operation, not invoicing on behalf of one) and
  `getOrgClient(uid, idEmpresa)` (organization-specific test/live key, reserved for the
  domain calls — customers, products, invoices — that specs 29 and 30 add). It might
  look like Personalización (spec 31) belongs on the `getOrgClient` side too, since it
  changes what a *comprobante* looks like — but Facturapi's logo/customization/series
  endpoints only accept the platform key (`"Esta operación requiere una API key de
  producción"` otherwise), so `[id]/customize/actions.ts` uses `getRootClient()` and
  validates tenant ownership itself, same as General.
- `getOrgClient` takes **no `mode` parameter**. It resolves the organization via
  `getOrganizationByUid` (which enforces the tenant filter), reads `is_live` from that row,
  and picks the matching key internally. The original project took `mode` as a function
  argument and even accepted it as a `?mode=` query param that won the DB's actual setting —
  so `?mode=live` in a URL was enough to invoice in production. Resolving the mode *inside*
  the client, never as an argument, makes that class of mistake impossible from any call site.
- Payroll reconciliation, cancellation, status checks and XML/PDF/acuse downloads use `getOrgClientForStoredMode` with the issuer and mode saved on the receipt, after tenant validation. If that mode's key is missing, downloads report which key is unavailable without falling back to the other mode. New payroll stamping still uses `getOrgClient` and the issuer's current mode. Spec 105's automated checks simulate the provider; real Test and Live receipt verification remains pending.
- In spec 28, `is_live` stays `0` on every row and there is no UI to change it — Live mode
  ships in spec 30, alongside the invoices that are the only thing that makes it consequential.
  When `is_live` does flip to `true` (spec 30), `getOrgClient` requires both a stored live key
  and `certificate.has_certificate` (checked via `getRootClient().organizations.retrieve`)
  before it will construct a live client.
