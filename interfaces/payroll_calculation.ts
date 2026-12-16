import { IPayrollPeriodRow, IPayrollPeriodStatusStamp } from "@/interfaces/payroll_period";
import { IPayrollPaidTreatment } from "@/interfaces/payroll_treatment_commission";
import { IPayrollSoldProduct } from "@/interfaces/payroll_product_sales_commission";
import { IPayrollOvertimeDay } from "@/interfaces/payroll_overtime";
import { IPayrollDiscountedAbsence } from "@/interfaces/payroll_absence";
import { IPayrollDiscountedLateness } from "@/interfaces/payroll_lateness";
import type { IPayrollPendingDayRow } from "@/interfaces/payroll_pending_days";
import type { Article174SkipReason, IArticle174IsrBreakdown } from "@/interfaces/payroll_christmas_bonus";
import type { IPtuPaymentBreakdown } from "@/interfaces/payroll_ptu";
import { IIsrBreakdown, IsrSkipReason, IsrStatus } from "@/interfaces/payroll_isr";
import type { IImssBreakdown, IImssRowSummary, ImssSkipReason } from "@/interfaces/payroll_imss";
import type { PayrollCfdiCancelledReceipt, PayrollCfdiRowState, PayrollIssuerSummary } from "@/interfaces/payroll_cfdi";

export type PayrollType = "O" | "F";

// Fila de la tabla de Procesar nómina: el snapshot más los datos actuales del empleado, vía JOIN.
export interface IPayrollEmployeeRow extends IImssRowSummary {   // imss_estado, imss_motivo, imss_retenido (spec 91): 'X' fuera de la nómina fiscal ordinaria
  id_period_employee: number;
  id_empleado:        number;
  codigo_empleado:    string;
  nombre_completo:    string;
  id_puesto:          number;
  nombre_puesto:      string;
  tipo_nomina:        PayrollType;
  salario_diario:     number;
  dias:               number;   // días netos pagados (calendario − dias_falta)
  dias_falta:         number;
  dias_retardo:       number;   // días descontados por retardos (spec 63), ya con tope
  dias_retardo_sin_tope: number;
  importe_salario:    number;
  consultas_atendidas: number;
  importe_comision:    number;
  tratamientos_onicomicosis:     number;
  importe_comision_tratamientos: number;
  piezas_vendidas:               number;
  importe_comision_productos:    number;
  horas_extra_dobles:  number;
  horas_extra_triples: number;
  importe_horas_extra: number;  // dobles + triples, calculado en el SELECT
  bono_puntualidad_resultado: "C" | "P" | "N";   // spec 64
  bono_puntualidad_retardos:  number;
  bono_puntualidad_faltas:    number;
  bono_puntualidad_maximo:    number | null;     // máximo aplicado; null si 'N'
  importe_bono_puntualidad:   number;
  bono_asistencia_resultado:  "C" | "P" | "N";   // spec 65
  bono_asistencia_faltas:     number;
  importe_bono_asistencia:    number;
  bono_extension_asignado:    boolean;           // spec 68
  bono_extension_dias:        number;
  importe_bono_extension:     number;
  dias_prima_vacacional:      number;            // spec 78
  importe_prima_vacacional:   number;
  dias_vacaciones_pagadas:    number;
  importe_vacaciones_pagadas: number;
  dias_aguinaldo:     number;         // spec 87; 0 en periodos ordinarios
  importe_aguinaldo:  number;
  importe_ptu:        number;         // spec 90; 0 salvo en un periodo extraordinario de PTU
  ptu:                IPtuPaymentBreakdown | null;   // spec 90: desglose congelado de la PTU; null fuera de un periodo PTU
  dias_pendientes:    number;         // spec 97; días ya trabajados capturados y pagados en este periodo
  importe_dias_pendientes: number;
  importe_gravado:    number | null;  // spec 87: gravado del aguinaldo; null en operativa o con el exento sin calcular
  importe_exento:     number | null;
  total_percepciones: number;  // importe_salario + las tres comisiones + importe_horas_extra + importe_bono_puntualidad + importe_bono_asistencia + importe_bono_extension + importe_aguinaldo, calculado en el SELECT
  isr_estado:         IsrStatus;      // spec 70 (ISR art. 174 en un periodo extraordinario); siempre 'X' en operativa
  isr_retenido:       number | null;  // null salvo en 'C'
  total_deducciones:  number;         // ISNULL(SUM(period_employee_deductions.importe), 0), calculado en el SELECT
  neto:               number;         // total_percepciones − total_deducciones, calculado en el SELECT
  calculated_at:      string;   // "YYYY-MM-DD HH:mm:ss"
}

// Empleado de la frecuencia y sucursal del periodo sin salario capturado para el tipo seleccionado.
export interface IPayrollExcludedEmployee {
  id_empleado:     number;
  codigo_empleado: string;
  nombre_completo: string;
}

// Spec 96: empleado elegible hoy que no tiene fila en el cálculo guardado, por tipo de nómina.
export interface IPayrollMissingEmployee {
  id_empleado:     number;
  codigo_empleado: string;
  nombre_completo: string;
  tipo_nomina:     PayrollType;   // 'O' u 'F': de cuál de las dos nóminas falta
}

export interface IPayrollProcessFilters {
  idPeriod:    number | null;   // null: periodo activo en curso, o el más reciente
  payrollType: PayrollType;     // URL: tipo=operativa|fiscal
  idPuesto:    number | null;
  search:      string;          // nombre o código, coincidencia parcial
}

// Renglones "IMSS no calculado" con el mismo motivo, con los empleados afectados para ligar a su pestaña IMSS.
export interface IImssNotCalculatedGroup {
  reason:    ImssSkipReason;
  employees: number;
  affected:  { id_empleado: number; nombre_completo: string }[];
}

export interface IPayrollProcessPage {
  period:            IPayrollPeriodRow | null;
  periodOptions:     Pick<IPayrollPeriodRow, "id_period" | "codigo" | "fecha_inicio" | "fecha_fin" | "status">[];
  rows:              IPayrollEmployeeRow[];                           // ya filtradas por puesto y búsqueda
  totals:            { employees: number; importeSalario: number; importeComision: number; importeComisionTratamientos: number; importeComisionProductos: number; importeHorasExtra: number; importeBonoPuntualidad: number; importeBonoAsistencia: number; importeBonoExtension: number; importeVacaciones: number; importeAguinaldo: number; importePtu: number; importeDiasPendientes: number; importeGravado: number; importeExento: number; totalPercepciones: number; importeIsr: number; importeImss: number; totalNeto: number };   // de todo el tipo, sin filtros
  isrNotCalculated:  { reason: IsrSkipReason | Article174SkipReason; employees: number }[];   // renglones 'N' por motivo (spec 70, o ISR art. 174 en un periodo extraordinario), de todo el tipo, sin filtros
  imssNotCalculated: IImssNotCalculatedGroup[];   // renglones 'N' por motivo (spec 91), de todo el tipo, sin filtros
  puestoOptions:     { id_puesto: number; name: string }[];
  excludedEmployees: IPayrollExcludedEmployee[];
  lastCalculatedAt:  string | null;
  overtimeRecalculationNeeded: boolean;   // aviso "Recalcula"; solo puede ser true en estatus 2
  absenceRecalculationNeeded:  boolean;   // ídem, para las faltas (spec 62)
  latenessRecalculationNeeded: boolean;   // ídem, para los retardos (spec 63)
  punctualityBonusRecalculationNeeded: boolean;   // ídem, para el bono de puntualidad (spec 64)
  attendanceBonusRecalculationNeeded:  boolean;   // ídem, para el bono de asistencia (spec 65)
  shiftExtensionBonusRecalculationNeeded: boolean;   // ídem, para el bono por extensión de jornada (spec 68)
  isrRecalculationNeeded: boolean;   // ídem, para el ISR de la nómina fiscal (spec 70)
  imssRecalculationNeeded: boolean;  // ídem, para el IMSS de la nómina fiscal (spec 91)
  exemptionRecalculationNeeded: boolean;   // ídem, para el gravado/exento de las percepciones fiscales (spec 73)
  vacationPayRecalculationNeeded: boolean;   // ídem, para la prima vacacional y las vacaciones pagadas (spec 78)
  extraordinaryRecalculationNeeded: boolean;   // ídem, para el aguinaldo o la PTU de un periodo extraordinario (specs 87 y 90)
  pendingDaysRecalculationNeeded: boolean;   // ídem, para los días pendientes de pago (spec 97)
  // Spec 96: empleados elegibles hoy sin fila en el cálculo guardado. A diferencia de `excludedEmployees`,
  // trae siempre los dos tipos de nómina: el candado que alimenta es del periodo completo.
  missingEmployees: IPayrollMissingEmployee[];
  pendingDaysNotCovered: IPayrollMissingEmployee[];   // spec 97; informativo, no bloquea nada
  recalculationNeeded: boolean;   // spec 94: el `or` de las trece banderas anteriores (spec 97 añadió la treceava)
  statusStamp: IPayrollPeriodStatusStamp | null;   // spec 94: solo se consulta en estatus 3 y 4
  // Spec 98: candado de Reabrir. Solo se consulta en estatus 4; `false` en cualquier otro.
  hasStampedLiveReceipts: boolean;
  // Spec 98: estado "CFDI" de cada fila fiscal y el emisor que timbraría hoy. Solo se consultan
  // en la nómina fiscal (`tipo=fiscal`); vacíos en la operativa, donde la columna no aparece.
  cfdiStates: Map<number, PayrollCfdiRowState>;
  payrollIssuer: PayrollIssuerSummary;
}

// Una línea de la tarjeta "Percepciones totales": "sueldo_base" o "comision_consultas".
export interface IPayrollPerceptionLine {
  key:         string;          // identificador estable, se usa como React key: "sueldo_base"
  label:       string;          // "Sueldo base"
  description: string;          // "15 días × $333.33 diarios"
  note:        string | null;   // "Ingresó el 22/09/2026, proporcional" o null
  amount:      number;          // importe ya redondeado a 2 decimales
  // Gravado y exento de la línea (spec 73). null en la vista operativa. En fiscal, taxed y exento son null si la
  // línea quedó "No calculado" o el snapshot es anterior a la spec 73; note explica cuál de los dos casos es.
  taxBreakdown: { taxed: number | null; exempt: number | null; note: string } | null;
}

// Lo que arma buildPerceptionLines: la línea sin el gravado/exento, que se agrega desde los renglones guardados.
export type IPayrollPerceptionLineBase = Omit<IPayrollPerceptionLine, "taxBreakdown">;

export interface IPayrollEmployeeDetailFilters {
  idEmpleado:  number;
  idPeriod:    number;          // obligatorio: sin periodo se llama a notFound()
  payrollType: PayrollType;
  idPuesto:    number | null;   // solo para Anterior / Siguiente y Regresar
  search:      string;          // ídem
}

// Fila del snapshot `payroll.period_employees` para un empleado y tipo, con el desglose del ISR (spec 70).
export interface IPayrollEmployeeSnapshot extends IIsrBreakdown, IImssRowSummary {
  imss: IImssBreakdown | null;   // spec 91: desglose congelado; solo existe con imss_estado = 'C'
  salario_diario:  number;
  dias:            number;   // días netos pagados (calendario − dias_falta)
  dias_falta:      number;
  dias_retardo:    number;   // días descontados por retardos (spec 63), ya con tope
  dias_retardo_sin_tope: number;
  importe_salario: number;
  consultas_atendidas: number;
  importe_comision:    number;
  tratamientos_onicomicosis:     number;
  importe_por_tratamiento:       number;
  importe_comision_tratamientos: number;
  piezas_vendidas:               number;
  importe_comision_productos:    number;
  horas_extra_dobles:            number;
  horas_extra_triples:           number;
  importe_horas_extra_dobles:    number;
  importe_horas_extra_triples:   number;
  limite_horas_dobles_aplicado:  number;
  bono_puntualidad_resultado:    "C" | "P" | "N";   // spec 64
  bono_puntualidad_retardos:     number;
  bono_puntualidad_faltas:       number;
  bono_puntualidad_maximo:       number | null;     // máximo aplicado; null si 'N'
  importe_bono_puntualidad:      number;
  bono_asistencia_resultado:     "C" | "P" | "N";   // spec 65
  bono_asistencia_faltas:        number;
  importe_bono_asistencia:       number;
  bono_extension_asignado:       boolean;           // spec 68
  bono_extension_dias:           number;
  importe_bono_extension:        number;
  dias_prima_vacacional:         number;            // spec 78
  importe_prima_vacacional:      number;
  dias_vacaciones_pagadas:       number;
  importe_vacaciones_pagadas:    number;
  dias_aguinaldo:                number;            // spec 87; 0 en periodos ordinarios
  importe_aguinaldo:             number;
  importe_ptu:                   number;            // spec 90; 0 salvo en un periodo extraordinario de PTU
  ptu:                           IPtuPaymentBreakdown | null;   // spec 90: desglose congelado; null fuera de un periodo PTU
  dias_pendientes:               number;            // spec 97; días ya trabajados capturados y pagados en este periodo
  importe_dias_pendientes:       number;
  calculated_at:   string;      // "YYYY-MM-DD HH:mm:ss"
}

export interface IPayrollSdi {
  estado: "C" | "E";
  motivo: string | null;
  salario_diario_fiscal: number | null;
  fecha_ingreso: string | null;
  fecha_referencia: string | null;
  antiguedad_anios: number | null;
  dias_vacaciones: number | null;
  dias_aguinaldo: number | null;
  porcentaje_prima_vacacional: number | null;
  factor_integracion: number | null;
  salario_diario_integrado: number | null;
  origen: "procesamiento" | "timbrado" | "manual";
}

export interface IPayrollEmployeeDetail {
  period:   IPayrollPeriodRow;
  employee: {
    id_empleado:     number;
    codigo_empleado: string;
    nombre_completo: string;
    nombre_puesto:   string;
    foto_url:        string | null;
    activo:          boolean;
    fecha_ingreso:   string;    // "YYYY-MM-DD"
    tipo_regimen:    string | null;   // RH.empleados.tipo_regimen actual (spec 91: el IMSS solo aplica al 02)
  };
  // null si el empleado no está en la nómina del tipo pedido (o si el periodo sigue en estatus 1).
  snapshot:         IPayrollEmployeeSnapshot | null;
  sdi:              IPayrollSdi | null;
  sdiCanRegenerate: boolean;
  perceptions:      IPayrollPerceptionLine[];   // [] si snapshot es null
  totalPerceptions: number;                     // suma de perceptions[].amount
  // Suma de lo gravado y de lo exento (spec 73); null en operativa o si alguna línea no tiene su desglose.
  totalTaxed:       number | null;
  totalExempt:      number | null;
  totalDeductions:  number;                     // ISNULL(SUM(period_employee_deductions.importe), 0); 0 si snapshot es null (spec 70)
  // Spec 87: desglose congelado del ISR art. 174 del aguinaldo; solo en la vista fiscal de un periodo extraordinario.
  article174:       IArticle174IsrBreakdown | null;
  paidTreatments:   IPayrollPaidTreatment[];    // [] en fiscal o sin tratamientos pagados
  soldProducts:     IPayrollSoldProduct[];      // [] en fiscal o sin ventas pagadas
  overtimeDays:     IPayrollOvertimeDay[];      // [] en fiscal o sin días pagados
  discountedAbsences: IPayrollDiscountedAbsence[];  // [] si no hay faltas descontadas
  discountedLateness: IPayrollDiscountedLateness[]; // [] si no hay retardos descontados
  pendingDays:        IPayrollPendingDayRow[];      // [] sin días pendientes pagados en este renglón
  // Spec 98: estado del CFDI y el emisor vigente; null fuera de la vista fiscal de un periodo ordinario.
  cfdi:               PayrollCfdiRowState | null;
  payrollIssuer:      PayrollIssuerSummary | null;
  // Spec 99: historial de recibos cancelados del periodo; [] fuera de la vista fiscal de un periodo ordinario.
  cancelledReceipts:  PayrollCfdiCancelledReceipt[];
  navigation: {
    previousEmployeeId: number | null;
    nextEmployeeId:     number | null;
  };
}
