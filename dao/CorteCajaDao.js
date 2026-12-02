import { BaseDao } from './BaseDao.js';

const INCLUDE_EMPLEADO = {
    select: { id: true, nombre: true, apellidoPaterno: true, apellidoMaterno: true },
};

const INCLUDE_DEFAULT = {
    aperturaCaja: {
        select: {
            id: true,
            fechaApertura: true,
            montoInicial: true,
            estado: true,
            caja: { select: { id: true, nombre: true } },
        },
    },
    empleado: INCLUDE_EMPLEADO,
};

export class CorteCajaDao extends BaseDao {
    constructor() {
        super('corteCaja', {
            omit: {
                createdAt: true,
                updatedAt: true,
                deletedAt: true,
            },
        });
    }

    async getAll(additionalWhere = {}, additionalOrderBy = [{ id: 'desc' }, { fechaCorte: 'desc' }], empresaId, sucursalId) {
        return this.prisma.corteCaja.findMany({
            where: this.aplicarFiltrosContexto({ deletedAt: null, ...additionalWhere }, empresaId, sucursalId),
            omit: this.omit,
            include: INCLUDE_DEFAULT,
            orderBy: additionalOrderBy,
        });
    }

    async getById(id, empresaId, sucursalId) {
        return this.prisma.corteCaja.findFirst({
            where: this.aplicarFiltrosContexto({ id: Number(id), deletedAt: null }, empresaId, sucursalId),
            omit: this.omit,
            include: INCLUDE_DEFAULT,
        });
    }

    async getByApertura(aperturaCajaId, empresaId = undefined, sucursalId = undefined) {
        return this.prisma.corteCaja.findMany({
            where: this.aplicarFiltrosContexto({ aperturaCajaId, deletedAt: null }, empresaId, sucursalId),
            omit: this.omit,
            include: INCLUDE_DEFAULT,
            orderBy: { fechaCorte: 'desc' },
        });
    }
}

export const corteCajaDao = new CorteCajaDao();
