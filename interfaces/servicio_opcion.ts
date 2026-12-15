export interface IServicioOpcion {
    id_servicio_opcion: number;
    id_servicio:        number;
    nombre:             string;
    descripcion:        string;
    precio:             number;
    product_key?:       string | null;
    unit_key?:          string | null;
    tax_included?:      boolean | null;
    id_sucursal:        number;
    status:             boolean;
}
