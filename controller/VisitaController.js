import { visitaDao } from '../dao/VisitaDao.js';
import { tipoVisitaDao } from '../dao/TipoVisitaDao.js';
import { prisma } from '../dao/BaseDao.js';
import { BaseController } from './BaseController.js';

const METODOS_PAGO_VISITA = ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA'];

function obtenerFechaMexicoHoy() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Mexico_City',
    }).format(new Date());
}

export class VisitaController extends BaseController {
    constructor() {
        super(visitaDao);
    }

    /**
     * POST /api/visitas
     * Registra un visitante eventual sin membresía e integra el cobro a la caja abierta de la sucursal.
     * Body: { nombreVisitante, tipoVisitaId, metodoPago?, aperturaCajaId?, observaciones? }
     */
    crear = async (req, res) => {
        try {
            const { nombreVisitante, tipoVisitaId, observaciones, metodoPago, aperturaCajaId } = req.body;
            const empresaId = this.obtenerEmpresaId(req);
            const sucursalId = this.obtenerSucursalId(req);
            const empleadoId = req.usuario?.empleadoId ?? req.user?.empleadoId ?? null;

            if (!nombreVisitante?.trim()) throw new Error('El nombre del visitante es requerido');
            if (!tipoVisitaId) throw new Error('El tipo de visita es requerido');

            const metodoPagoNormalizado = (metodoPago || 'EFECTIVO').toString().trim().toUpperCase();
            if (!METODOS_PAGO_VISITA.includes(metodoPagoNormalizado)) {
                throw new Error('Método de pago inválido. Use EFECTIVO, TARJETA o TRANSFERENCIA');
            }

            const tipoVisita = await tipoVisitaDao.getById(Number(tipoVisitaId), empresaId, sucursalId);
            if (!tipoVisita) throw new Error('El tipo de visita especificado no existe');

            const sucursalNumerica =
                sucursalId && sucursalId !== 'todas' && !isNaN(Number(sucursalId))
                    ? Number(sucursalId)
                    : null;

            const visita = await prisma.$transaction(async (tx) => {
                let apertura = null;
                if (aperturaCajaId && !isNaN(Number(aperturaCajaId))) {
                    apertura = await tx.aperturaCaja.findFirst({
                        where: {
                            id: Number(aperturaCajaId),
                            estado: 'ABIERTA',
                            deletedAt: null,
                            ...(empresaId ? { empresaId: Number(empresaId) } : {}),
                            ...(sucursalNumerica ? { sucursalId: sucursalNumerica } : {}),
                        },
                    });
                    if (!apertura) {
                        throw new Error('La apertura de caja especificada no está abierta o pertenece a otra sucursal');
                    }
                } else if (sucursalNumerica) {
                    apertura = await tx.aperturaCaja.findFirst({
                        where: {
                            estado: 'ABIERTA',
                            deletedAt: null,
                            sucursalId: sucursalNumerica,
                            ...(empresaId ? { empresaId: Number(empresaId) } : {}),
                        },
                        orderBy: { fechaApertura: 'desc' },
                    });
                }

                const empresaDestino = apertura?.empresaId ?? (empresaId ? Number(empresaId) : tipoVisita.empresaId ?? 1);
                const sucursalDestino = apertura?.sucursalId ?? sucursalNumerica ?? tipoVisita.sucursalId ?? 1;

                const nuevaVisita = await tx.visita.create({
                    data: {
                        nombreVisitante: nombreVisitante.trim(),
                        tipoVisitaId: Number(tipoVisitaId),
                        costo: tipoVisita.costo,
                        metodoPago: metodoPagoNormalizado,
                        aperturaCajaId: apertura ? apertura.id : null,
                        observaciones: observaciones ? observaciones.trim() : null,
                        fechaHora: new Date(),
                        empresaId: empresaDestino,
                        sucursalId: sucursalDestino,
                    },
                });

                if (apertura) {
                    const afectaEfectivo = metodoPagoNormalizado === 'EFECTIVO';
                    const notasMovimiento = [
                        `Método: ${metodoPagoNormalizado}`,
                        observaciones?.trim() ? observaciones.trim() : null,
                    ]
                        .filter(Boolean)
                        .join(' | ');

                    await tx.movimientoCaja.create({
                        data: {
                            empresaId: apertura.empresaId,
                            sucursalId: apertura.sucursalId,
                            aperturaCajaId: apertura.id,
                            empleadoId: empleadoId ? Number(empleadoId) : apertura.empleadoId,
                            visitaId: nuevaVisita.id,
                            origen: 'VISITA',
                            tipo: 'ENTRADA',
                            monto: tipoVisita.costo,
                            concepto: `Visita - ${nombreVisitante.trim()} (${tipoVisita.nombre})`,
                            estado: 'VALIDADO',
                            afectaEfectivo,
                            observaciones: notasMovimiento || null,
                        },
                    });
                }

                return nuevaVisita;
            });

            const visitaCompleta = await this.dao.getById(visita.id, empresaId, sucursalId);

            return this.respuestaExito(res, visitaCompleta, 'Visita registrada correctamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * GET /api/visitas
     * Listado de visitas. Soporta filtro por rango de fechas y sucursal.
     * Query: ?fechaInicio=YYYY-MM-DD&fechaFin=YYYY-MM-DD
     */
    obtenerTodos = async (req, res) => {
        try {
            const { fechaInicio, fechaFin } = req.query;
            const contexto = {
                empresaId: this.obtenerEmpresaId(req),
                sucursalId: req.query.sucursalId ?? this.obtenerSucursalId(req),
            };

            let visitas;
            if (fechaInicio && fechaFin) {
                visitas = await this.dao.obtenerVisitasPorPeriodo(fechaInicio, fechaFin, contexto);
            } else if (fechaInicio) {
                visitas = await this.dao.obtenerVisitasPorPeriodo(fechaInicio, fechaInicio, contexto);
            } else {
                const hoy = obtenerFechaMexicoHoy();
                visitas = await this.dao.obtenerVisitasPorPeriodo(hoy, hoy, contexto);
            }

            return this.respuestaExito(res, visitas, 'Visitas obtenidas exitosamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * PUT /api/visitas/:id
     * Actualiza los datos operativos de una visita existente.
     */
    actualizar = async (req, res) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) throw new Error('ID de visita no válido');

            const empresaId = this.obtenerEmpresaId(req);
            const sucursalId = this.obtenerSucursalId(req);

            const visitaActual = await this.dao.getById(id, empresaId, sucursalId);
            if (!visitaActual) return this.respuestaNoEncontrado(res, 'Visita no encontrada');

            const data = {};
            if (req.body.nombreVisitante !== undefined) {
                if (!req.body.nombreVisitante?.trim()) throw new Error('El nombre del visitante es requerido');
                data.nombreVisitante = req.body.nombreVisitante.trim();
            }
            if (req.body.tipoVisitaId !== undefined) {
                const tipoVisita = await tipoVisitaDao.getById(Number(req.body.tipoVisitaId), empresaId, sucursalId);
                if (!tipoVisita) throw new Error('El tipo de visita especificado no existe');
                data.tipoVisitaId = tipoVisita.id;
                data.costo = tipoVisita.costo;
            }
            if (req.body.metodoPago !== undefined) {
                const metodoNormalizado = req.body.metodoPago.toString().trim().toUpperCase();
                if (!METODOS_PAGO_VISITA.includes(metodoNormalizado)) {
                    throw new Error('Método de pago inválido. Use EFECTIVO, TARJETA o TRANSFERENCIA');
                }
                data.metodoPago = metodoNormalizado;
            }
            if (req.body.observaciones !== undefined) {
                data.observaciones = req.body.observaciones?.trim() || null;
            }

            await this.dao.update(id, data, empresaId, sucursalId);
            const visita = await this.dao.getById(id, empresaId, sucursalId);
            return this.respuestaExito(res, visita, 'Visita actualizada correctamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * DELETE /api/visitas/:id
     * Eliminación lógica de una visita.
     */
    eliminar = async (req, res) => {
        try {
            const empresaId = this.obtenerEmpresaId(req);
            const sucursalId = this.obtenerSucursalId(req);
            const registro = await this.dao.delete(Number(req.params.id), empresaId, sucursalId);
            return this.respuestaExito(res, registro, 'Visita eliminada correctamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };
}

export const visitaController = new VisitaController();
