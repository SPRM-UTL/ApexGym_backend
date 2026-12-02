import { BaseDao, prisma } from './BaseDao.js';

export class AsistenciaDao extends BaseDao {
    constructor() {
        super('asistencia');
    }

    // ─── Inclusión estándar para consultas ───────────────────────────────────
    get #include() {
        return {
            cliente: {
                select: {
                    id: true,
                    nombre: true,
                    apellidoPaterno: true,
                    apellidoMaterno: true,
                    telefono: true,
                    usuario: {
                        select: { fotoUrl: true }
                    }
                }
            },
            clienteMembresia: {
                include: {
                    tipoMembresia: true,
                    estadoMembresia: true
                }
            }
        };
    }

    async getAll(additionalWhere = {}, _orderBy = undefined, empresaId = undefined, sucursalId = undefined) {
        return this.model.findMany({
            where: this.aplicarFiltrosContexto({ deletedAt: null, ...additionalWhere }, empresaId, sucursalId),
            include: this.#include,
            orderBy: { fechaHora: 'desc' },
            omit: this.omit
        });
    }

    async getById(id, empresaId = undefined, sucursalId = undefined) {
        return this.model.findFirst({
            where: this.aplicarFiltrosContexto({ id: Number(id), deletedAt: null }, empresaId, sucursalId),
            include: this.#include,
            omit: this.omit
        });
    }

    /**
     * Retorna el listado histórico de entradas de un socio.
     * @param {number} clienteId
     * @param {{ limite?: number, pagina?: number, empresaId?: number, sucursalId?: number|string|null }} opciones
     */
    async obtenerHistorialPorCliente(clienteId, { limite = 20, pagina = 1, empresaId = undefined, sucursalId = undefined } = {}) {
        const skip = (pagina - 1) * limite;
        const where = this.aplicarFiltrosContexto({ clienteId: Number(clienteId), deletedAt: null }, empresaId, sucursalId);
        const [registros, total] = await Promise.all([
            this.model.findMany({
                where,
                include: this.#include,
                orderBy: { fechaHora: 'desc' },
                take: limite,
                skip,
                omit: this.omit
            }),
            this.model.count({ where })
        ]);
        return { registros, total, pagina, limite };
    }

    /**
     * Consulta todos los accesos registrados en una fecha.
     * Si no se pasa fecha usa el día de hoy.
     * @param {Date|string} [fecha]
     */
    async obtenerAsistenciasDelDia(fecha, { empresaId = undefined, sucursalId = undefined } = {}) {
        let inicio;
        let fin;
        if (typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha.trim())) {
            const limpia = fecha.trim();
            inicio = new Date(`${limpia}T00:00:00.000-06:00`);
            fin = new Date(`${limpia}T23:59:59.999-06:00`);
        } else {
            const dia = fecha ? new Date(fecha) : new Date();
            inicio = new Date(dia);
            inicio.setHours(0, 0, 0, 0);
            fin = new Date(dia);
            fin.setHours(23, 59, 59, 999);
        }

        return this.model.findMany({
            where: this.aplicarFiltrosContexto({
                deletedAt: null,
                fechaHora: { gte: inicio, lte: fin }
            }, empresaId, sucursalId),
            include: this.#include,
            orderBy: { fechaHora: 'desc' },
            omit: this.omit
        });
    }
}

export const asistenciaDao = new AsistenciaDao();
