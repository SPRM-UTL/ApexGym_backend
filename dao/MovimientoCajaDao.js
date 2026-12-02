import { BaseDao } from './BaseDao.js';

const INCLUDE_EMPLEADO = {
    select: { id: true, nombre: true, apellidoPaterno: true, apellidoMaterno: true },
};

const INCLUDE_DEFAULT = {
    aperturaCaja: {
        select: {
            id: true,
            fechaApertura: true,
            estado: true,
            caja: { select: { id: true, nombre: true } },
        },
    },
    empleado: INCLUDE_EMPLEADO,
    venta: {
        select: {
            id: true,
            folioVentaId: true,
            estado: true,
            metodoPago: {
                select: { id: true, nombre: true, codigo: true },
            },
        },
    },
    visita: {
        select: {
            id: true,
            nombreVisitante: true,
            metodoPago: true,
            costo: true,
            tipoVisita: {
                select: { id: true, nombre: true },
            },
        },
    },
    devolucion: {
        select: {
            metodoPago: {
                select: { id: true, nombre: true, codigo: true },
            },
        },
    },
    transaccionPago: {
        select: {
            proveedor: true,
            folioVoucher: true,
        },
    },
};

export class MovimientoCajaDao extends BaseDao {
    constructor() {
        super('movimientoCaja', {
            omit: {
                createdAt: false,
                updatedAt: true,
                deletedAt: true,
            },
        });
    }

    async getAll(additionalWhere = {}, additionalOrderBy = [{ id: 'desc' }, { createdAt: 'desc' }], empresaId, sucursalId) {
        return this.prisma.movimientoCaja.findMany({
            where: this.aplicarFiltrosContexto({
                deletedAt: null,
                OR: [
                    { ventaId: null },
                    { venta: { estado: { notIn: ['cancelada', 'cancelado'] } } },
                ],
                ...additionalWhere,
            }, empresaId, sucursalId),
            omit: this.omit,
            include: INCLUDE_DEFAULT,
            orderBy: additionalOrderBy,
        });
    }

    async getById(id, empresaId, sucursalId) {
        return this.prisma.movimientoCaja.findFirst({
            where: this.aplicarFiltrosContexto({ id: Number(id), deletedAt: null }, empresaId, sucursalId),
            omit: this.omit,
            include: INCLUDE_DEFAULT,
        });
    }

    async getAllByApertura(aperturaCajaId, empresaId = undefined, sucursalId = undefined) {
        return this.prisma.movimientoCaja.findMany({
            where: this.aplicarFiltrosContexto({
                aperturaCajaId,
                deletedAt: null,
                OR: [
                    { ventaId: null },
                    { venta: { estado: { notIn: ['cancelada', 'cancelado'] } } },
                ],
            }, empresaId, sucursalId),
            omit: this.omit,
            include: INCLUDE_DEFAULT,
            orderBy: { createdAt: 'asc' },
        });
    }
}

export const movimientoCajaDao = new MovimientoCajaDao();
