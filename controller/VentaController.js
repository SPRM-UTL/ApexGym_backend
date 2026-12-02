
import { ventaDao } from '../dao/VentaDao.js';
import { BaseController } from './BaseController.js';
import { ResponseModel } from '../modelos/ResponseModel.js';
import { pagoService } from '../services/PagoService.js';

export class VentaController extends BaseController {
    constructor(dao = ventaDao) {
        super(dao);
    }

    obtenerTodos = async (req, res) => {
        try {
            const pagina = Number(req.query.pagina ?? 1);
            const limiteSolicitado = Number(req.query.limite ?? 20);
            let clienteId = req.query.clienteId === undefined
                ? undefined
                : this.leerId(req.query.clienteId, 'cliente');

            if (req.usuario?.esCliente || req.user?.esCliente) {
                const clienteUsuarioId = req.usuario?.clienteId ?? req.user?.clienteId;
                if (clienteUsuarioId) {
                    clienteId = Number(clienteUsuarioId);
                }
            }
            const cliente = typeof req.query.cliente === 'string'
                ? req.query.cliente.trim()
                : '';
            const busqueda = typeof req.query.q === 'string' ? req.query.q.trim() : '';
            const estado = req.query.estado;
            const estadoEntrega = req.query.estadoEntrega;
            const metodoPagoId = req.query.metodoPagoId === undefined
                ? undefined
                : this.leerId(req.query.metodoPagoId, 'método de pago');
            const fechaDesde = this.leerFecha(req.query.fechaDesde, 'fecha desde');
            const fechaHasta = this.leerFecha(req.query.fechaHasta, 'fecha hasta');
            const aperturaCajaId = req.query.aperturaCajaId === undefined
                ? undefined
                : Number(req.query.aperturaCajaId);
            const empresaId = this.obtenerEmpresaId(req);
            const esCliente = Boolean(req.usuario?.esCliente || req.user?.esCliente);
            const sucursalId = esCliente ? 'todas' : this.obtenerSucursalId(req);

            if (
                !Number.isSafeInteger(pagina) || pagina < 1
                || !Number.isSafeInteger(limiteSolicitado) || limiteSolicitado < 1
                || (aperturaCajaId !== undefined && (!Number.isSafeInteger(aperturaCajaId) || aperturaCajaId < 1))
                || (req.query.cliente !== undefined && typeof req.query.cliente !== 'string')
                || cliente.length > 100
                || (req.query.q !== undefined && typeof req.query.q !== 'string')
                || busqueda.length > 100
                || (estado !== undefined && !['completada', 'cancelada', 'pendiente_pago', 'reembolsado'].includes(estado))
                || (estadoEntrega !== undefined && !['PENDIENTE_ENTREGA', 'ENTREGADO', 'NO_APLICA'].includes(estadoEntrega))
                || (fechaDesde && fechaHasta && fechaDesde > fechaHasta)
            ) {
                return res.status(400).json(new ResponseModel(
                    null,
                    1,
                    'Los filtros o parámetros de paginación no son válidos',
                    400
                ));
            }

            const resultado = await this.dao.obtenerVentas({
                pagina,
                limite: Math.min(limiteSolicitado, 100),
                clienteId,
                cliente,
                busqueda,
                fechaDesde,
                fechaHasta,
                metodoPagoId,
                estado,
                estadoEntrega,
                aperturaCajaId,
                empresaId,
                sucursalId,
            });

            try {
                await pagoService.expirarVentasPendientesVencidas({ empresaId, sucursalId });
            } catch (error) {
                console.error('No se pudieron revisar vencimientos de Mercado Pago al listar ventas:', error);
            }
            const ventasPendientes = (resultado.registros ?? []).filter(
                (v) => String(v.estado ?? '').toLowerCase() === 'pendiente_pago'
            );
            if (ventasPendientes.length > 0) {
                const reservasPendientes = ventasPendientes.filter((v) => v.esReservaMostrador);
                const digitalesPendientes = ventasPendientes.filter((v) => !v.esReservaMostrador);
                const tareas = [
                    ...reservasPendientes.map((v) => ({
                        ventaId: v.id,
                        operacion: 'expiración de reserva de mostrador',
                        ejecutar: () => this.dao.expirarReservasMostradorVencidas(v.id),
                    })),
                    ...digitalesPendientes.map((v) => ({
                        ventaId: v.id,
                        operacion: 'consulta del estado del pago digital',
                        ejecutar: () => pagoService.consultarEstadoVenta(v.id, empresaId),
                    })),
                ];
                const resultados = await Promise.allSettled(
                    tareas.map(({ ejecutar }) => ejecutar())
                );
                resultados.forEach((resultadoTarea, indice) => {
                    if (resultadoTarea.status === 'rejected') {
                        const tarea = tareas[indice];
                        console.error(
                            `No se pudo completar la ${tarea.operacion} para la venta ${tarea.ventaId}:`,
                            resultadoTarea.reason
                        );
                    }
                });
            }

            const resultadoActualizado = await this.dao.obtenerVentas({
                pagina,
                limite: Math.min(limiteSolicitado, 100),
                clienteId,
                cliente,
                busqueda,
                fechaDesde,
                fechaHasta,
                metodoPagoId,
                estado,
                estadoEntrega,
                aperturaCajaId,
                empresaId,
                sucursalId,
            });
            return this.respuestaExito(res, resultadoActualizado, 'Ventas obtenidas correctamente');
        } catch (error) {
            if (error.status === 400) {
                return res.status(400).json(new ResponseModel(null, 1, error.message, 400));
            }
            return this.respuestaError(res, error);
        }
    };

    obtenerResumen = async (req, res) => {
        try {
            const aperturaCajaId = req.query.aperturaCajaId === undefined
                ? undefined
                : Number(req.query.aperturaCajaId);
            if (
                aperturaCajaId !== undefined
                && (!Number.isSafeInteger(aperturaCajaId) || aperturaCajaId < 1)
            ) {
                return res.status(400).json(new ResponseModel(
                    null,
                    1,
                    'El ID de apertura de caja no es válido',
                    400
                ));
            }

            const resumen = await this.dao.obtenerResumenHistorial({
                aperturaCajaId,
                empresaId: this.obtenerEmpresaId(req),
                sucursalId: this.obtenerSucursalId(req),
            });
            return this.respuestaExito(res, resumen, 'Resumen de ventas obtenido correctamente');
        } catch (error) {
            if (error.status === 400) {
                return res.status(400).json(new ResponseModel(null, 1, error.message, 400));
            }
            return this.respuestaError(res, error);
        }
    };

    create = async (req, res) => {
        try {
            const {
                empleadoId,
                aperturaCajaId,
                metodoPagoId,
                detalleVenta,
                subtotal,
                total,
                montoRecibido,
            } = req.body;

            let clienteId = req.body.clienteId ?? req.body.clientId;

            // Si es un cliente autenticado o no se envió clienteId, resolver cliente asociado sin duplicar consulta
            if (!clienteId && req.usuario?.clienteId) {
                clienteId = req.usuario.clienteId;
            } else if (!clienteId && req.usuario?.id && req.usuario?.clienteId === undefined) {
                const clienteAsociado = await this.dao.prisma.cliente.findFirst({
                    where: { usuarioId: Number(req.usuario.id), deletedAt: null },
                    select: { id: true },
                });
                if (clienteAsociado) {
                    clienteId = clienteAsociado.id;
                }
            }

            // Si aún no hay clienteId (ej. venta rápida en mostrador), tomar el primer cliente activo
            if (!clienteId) {
                const primerCliente = await this.dao.prisma.cliente.findFirst({
                    where: { deletedAt: null },
                    orderBy: { id: 'asc' },
                    select: { id: true },
                });
                if (primerCliente) {
                    clienteId = primerCliente.id;
                }
            }

            // Si es pedido en línea (sin caja o empleado explícito), asociar a la caja abierta de la sucursal
            let idAperturaFinal = aperturaCajaId ? Number(aperturaCajaId) : null;
            let idEmpleadoFinal = empleadoId ? Number(empleadoId) : null;
            const sucursalId = this.obtenerSucursalId(req);
            const empresaId = this.obtenerEmpresaId(req);

            if (!idAperturaFinal || !idEmpleadoFinal) {
                if (sucursalId && sucursalId !== 'todas' && !isNaN(Number(sucursalId))) {
                    const cajaActiva = await this.dao.prisma.aperturaCaja.findFirst({
                        where: {
                            sucursalId: Number(sucursalId),
                            ...(empresaId ? { empresaId: Number(empresaId) } : {}),
                            estado: 'ABIERTA',
                            deletedAt: null,
                        },
                        orderBy: { id: 'desc' },
                    });

                    if (cajaActiva) {
                        idAperturaFinal = idAperturaFinal || cajaActiva.id;
                        idEmpleadoFinal = idEmpleadoFinal || cajaActiva.empleadoId;
                    }
                } else {
                    const cajaEmpresa = await this.dao.prisma.aperturaCaja.findFirst({
                        where: {
                            ...(empresaId ? { empresaId: Number(empresaId) } : {}),
                            estado: 'ABIERTA',
                            deletedAt: null,
                        },
                        orderBy: { id: 'desc' },
                    });
                    if (cajaEmpresa) {
                        idAperturaFinal = idAperturaFinal || cajaEmpresa.id;
                        idEmpleadoFinal = idEmpleadoFinal || cajaEmpresa.empleadoId;
                    }
                }
            }

            if (!idAperturaFinal) {
                const error = new Error('No hay una caja abierta en la sucursal seleccionada para procesar la venta.');
                error.code = 'APERTURA_CAJA_CERRADA';
                error.status = 409;
                throw error;
            }

            this.validar(idAperturaFinal, clienteId, detalleVenta);

            const rawUuid = req.get('x-idempotency-key') ?? req.body.uuidIdempotencia;
            const uuidIdempotencia = this.sanitizarUuid(rawUuid);

            const registro = await this.dao.create({
                empleadoId: this.leerId(idEmpleadoFinal, 'empleado'),
                aperturaCajaId: Number(idAperturaFinal),
                clienteId: Number(clienteId),
                usuarioId: this.leerId(req.usuario?.id, 'usuario autenticado'),
                empresaId,
                uuidIdempotencia,
                metodoPagoId: this.leerId(metodoPagoId, 'método de pago'),
                subtotal: this.leerMonto(subtotal, 'subtotal'),
                total: this.leerMonto(total, 'total'),
                montoRecibido: montoRecibido === undefined ? undefined : this.leerMonto(montoRecibido, 'monto recibido'),
                detalleVenta: this.normalizarDetalles(detalleVenta),
                pago: this.sanitizarPago(req.body.pago),
                esCompraCliente: Boolean(req.usuario?.esCliente || req.user?.esCliente),
            });

            return this.respuestaExito(
                res,
                registro,
                'Venta creada correctamente'
            );
        } catch (error) {
            if (error.code === 'APERTURA_CAJA_CERRADA') {
                return res.status(error.status).json(new ResponseModel(
                    { code: error.code },
                    1,
                    error.message,
                    error.status
                ));
            }
            if ([400, 403, 409, 502, 503].includes(error.status)) {
                return res.status(error.status).json(new ResponseModel(
                    null,
                    1,
                    error.message,
                    error.status
                ));
            }
            return this.respuestaError(res, error);
        }
    };

    sincronizarOffline = async (req, res) => {
        try {
            const { ventas } = req.body ?? {};
            if (!Array.isArray(ventas) || ventas.length === 0 || ventas.length > 100) {
                return res.status(400).json(new ResponseModel(
                    null,
                    1,
                    'Debes enviar un arreglo "ventas" con entre 1 y 100 registros',
                    400
                ));
            }

            const empresaId = this.obtenerEmpresaId(req);
            const sucursalContexto = this.obtenerSucursalId(req);
            const usuarioId = this.leerId(req.usuario?.id ?? req.user?.id, 'usuario autenticado');

            const sincronizadas = [];
            const duplicadas = [];
            const errores = [];
            const uuidsEnLote = new Set();

            const metodoEfectivo = await this.dao.prisma.metodoPago.findFirst({
                where: { codigo: 'EFECTIVO', estado: 'activo', deletedAt: null },
                select: { id: true, codigo: true },
            });

            for (const item of ventas) {
                const folioLocal = typeof item?.folioLocal === 'string' ? item.folioLocal.trim() : null;
                const uuidIdempotencia = this.sanitizarUuid(item?.uuidIdempotencia);

                if (!uuidIdempotencia) {
                    const msg = 'Cada venta sin conexión debe incluir un uuidIdempotencia válido';
                    errores.push({
                        uuidIdempotencia: item?.uuidIdempotencia ?? null,
                        folioLocal,
                        status: 400,
                        error: msg,
                        message: msg,
                    });
                    continue;
                }

                if (uuidsEnLote.has(uuidIdempotencia)) {
                    duplicadas.push({ uuidIdempotencia, folioLocal, ventaId: null });
                    continue;
                }
                uuidsEnLote.add(uuidIdempotencia);

                try {
                    const codigoEnviado = item?.metodoPagoCodigo !== undefined && item?.metodoPagoCodigo !== null
                        ? String(item.metodoPagoCodigo).trim().toUpperCase()
                        : null;

                    if (codigoEnviado && codigoEnviado !== 'EFECTIVO') {
                        const msg = 'Las ventas sin conexión solo están permitidas en efectivo';
                        errores.push({ uuidIdempotencia, folioLocal, status: 400, error: msg, message: msg });
                        continue;
                    }

                    let metodoPagoResuelto = null;
                    if (item?.metodoPagoId !== undefined && item?.metodoPagoId !== null && item?.metodoPagoId !== '') {
                        const idMetodo = Number(item.metodoPagoId);
                        if (!Number.isInteger(idMetodo) || idMetodo <= 0) {
                            const msg = 'Las ventas sin conexión solo están permitidas en efectivo';
                            errores.push({ uuidIdempotencia, folioLocal, status: 400, error: msg, message: msg });
                            continue;
                        }
                        metodoPagoResuelto = await this.dao.prisma.metodoPago.findFirst({
                            where: { id: idMetodo, estado: 'activo', deletedAt: null },
                            select: { id: true, codigo: true },
                        });
                    } else if (codigoEnviado === 'EFECTIVO') {
                        metodoPagoResuelto = metodoEfectivo;
                    }

                    if (!metodoPagoResuelto || String(metodoPagoResuelto.codigo ?? '').toUpperCase() !== 'EFECTIVO') {
                        const msg = 'Las ventas sin conexión solo están permitidas en efectivo';
                        errores.push({ uuidIdempotencia, folioLocal, status: 400, error: msg, message: msg });
                        continue;
                    }

                    const transaccionExistente = await this.dao.prisma.transaccionPago.findUnique({
                        where: { uuidIdempotencia },
                        select: { id: true, ventaId: true },
                    });
                    if (transaccionExistente) {
                        duplicadas.push({
                            uuidIdempotencia,
                            folioLocal,
                            ventaId: transaccionExistente.ventaId ?? null,
                        });
                        continue;
                    }

                    let clienteId = item?.clienteId ?? item?.clientId;
                    if (!clienteId) {
                        const primerCliente = await this.dao.prisma.cliente.findFirst({
                            where: { deletedAt: null },
                            orderBy: { id: 'asc' },
                            select: { id: true },
                        });
                        clienteId = primerCliente?.id;
                    }

                    let idAperturaFinal = item?.aperturaCajaId ? Number(item.aperturaCajaId) : null;
                    let idEmpleadoFinal = item?.empleadoId ? Number(item.empleadoId) : null;
                    const sucursalItem = item?.sucursalId ? Number(item.sucursalId) : sucursalContexto;

                    if (!idAperturaFinal || !idEmpleadoFinal) {
                        const cajaActiva = await this.dao.prisma.aperturaCaja.findFirst({
                            where: {
                                empresaId,
                                ...(sucursalItem && sucursalItem !== 'todas' ? { sucursalId: Number(sucursalItem) } : {}),
                                estado: 'ABIERTA',
                                deletedAt: null,
                            },
                            orderBy: { id: 'desc' },
                        });
                        if (cajaActiva) {
                            idAperturaFinal = idAperturaFinal || cajaActiva.id;
                            idEmpleadoFinal = idEmpleadoFinal || cajaActiva.empleadoId;
                        }
                    }

                    this.validar(idAperturaFinal, clienteId, item?.detalleVenta);

                    const ventaCreada = await this.dao.create({
                        empleadoId: this.leerId(idEmpleadoFinal, 'empleado'),
                        aperturaCajaId: Number(idAperturaFinal),
                        clienteId: Number(clienteId),
                        usuarioId,
                        empresaId,
                        uuidIdempotencia,
                        metodoPagoId: metodoPagoResuelto.id,
                        subtotal: this.leerMonto(item.subtotal, 'subtotal'),
                        total: this.leerMonto(item.total, 'total'),
                        montoRecibido: item.montoRecibido === undefined
                            ? undefined
                            : this.leerMonto(item.montoRecibido, 'monto recibido'),
                        detalleVenta: this.normalizarDetalles(item.detalleVenta),
                        pago: {},
                    });

                    sincronizadas.push({
                        uuidIdempotencia,
                        folioLocal,
                        venta: ventaCreada,
                    });
                } catch (errItem) {
                    if (errItem?.code === 'P2002' || errItem?.status === 409) {
                        const txDup = await this.dao.prisma.transaccionPago.findUnique({
                            where: { uuidIdempotencia },
                            select: { id: true, ventaId: true },
                        }).catch(() => null);
                        if (txDup) {
                            duplicadas.push({
                                uuidIdempotencia,
                                folioLocal,
                                ventaId: txDup.ventaId ?? null,
                            });
                            continue;
                        }
                    }
                    const statusErr = [400, 403, 404, 409].includes(errItem?.status) ? errItem.status : 400;
                    const msgErr = errItem?.message || 'No se pudo sincronizar la venta offline';
                    errores.push({
                        uuidIdempotencia,
                        folioLocal,
                        status: statusErr,
                        error: msgErr,
                        message: msgErr,
                    });
                }
            }

            return this.respuestaExito(
                res,
                { sincronizadas, duplicadas, errores },
                'Sincronización de ventas sin conexión procesada'
            );
        } catch (error) {
            if ([400, 403, 409].includes(error?.status)) {
                return res.status(error.status).json(new ResponseModel(null, 1, error.message, error.status));
            }
            return this.respuestaError(res, error);
        }
    };

    consultarEstadoPago = async (req, res) => {
        try {
            const ventaId = this.leerId(req.params.id, 'venta');
            const paymentId = typeof req.query.payment_id === 'string'
                ? req.query.payment_id
                : typeof req.query.collection_id === 'string'
                    ? req.query.collection_id
                    : null;
            const resultado = await pagoService.consultarEstadoVenta(
                ventaId,
                this.obtenerEmpresaId(req),
                paymentId
            );
            return this.respuestaExito(res, resultado, 'Estado del pago consultado correctamente');
        } catch (error) {
            if ([400, 401, 403, 404, 409, 502, 503].includes(error.status)) {
                return res.status(error.status).json(new ResponseModel(
                    null,
                    1,
                    error.message,
                    error.status
                ));
            }
            return this.respuestaError(res, error);
        }
    };

    crearCheckoutPago = async (req, res) => {
        try {
            const ventaId = this.leerId(req.params.id, 'venta');
            const pago = await pagoService.prepararCheckoutVenta(
                ventaId,
                this.obtenerEmpresaId(req)
            );
            return this.respuestaExito(res, pago, 'Checkout de Mercado Pago listo');
        } catch (error) {
            if ([400, 404, 409, 502, 503].includes(error.status)) {
                return res.status(error.status).json(new ResponseModel(
                    null,
                    1,
                    error.message,
                    error.status
                ));
            }
            return this.respuestaError(res, error);
        }
    };

    cancel = async (req, res) => {
        try {
            const id = this.leerId(req.params.id);
            const motivoCancelacion = req.body?.motivoCancelacion;
            const folioCancelacion = req.body?.folioCancelacion;
            const confirmacionTerminal = req.body?.confirmacionTerminal;
            if (
                typeof motivoCancelacion !== 'string'
                || !motivoCancelacion.trim()
                || motivoCancelacion.trim().length > 500
            ) {
                return res.status(400).json(new ResponseModel(
                    null,
                    1,
                    'El motivo de cancelación es obligatorio y no debe exceder 500 caracteres',
                    400
                ));
            }

            const respuesta = await this.dao.cancel(id, motivoCancelacion.trim(), {
                folioCancelacion,
                confirmacionTerminal,
            });

            return this.respuestaExito(
                res,
                respuesta,
                'Se canceló la venta con éxito'
            );
        } catch (error) {
            if ([400, 409, 422, 502, 503].includes(error.status)) {
                const detalles = { ...(error.code ? { code: error.code } : {}), ...(error.data ?? {}) };
                return res.status(error.status).json(new ResponseModel(
                    Object.keys(detalles).length > 0 ? detalles : null,
                    1,
                    error.message,
                    error.status
                ));
            }
            return this.respuestaError(res, error);
        }
    };

normalizarDetalles(detalleVenta) {
    if (!Array.isArray(detalleVenta)) {
        throw new Error("El detalle de la venta no es válido");
    }

    return detalleVenta.map((d) => {
        const tipoItem = String(d.tipoItem ?? "").trim().toUpperCase();
        const cantidad = Number(d.cantidad);

        if (!Number.isInteger(cantidad) || cantidad <= 0) {
            throw new Error("La cantidad debe ser un entero mayor que cero");
        }

        const detalle = {
            tipoItem,
            cantidad,
            descripcion: typeof d.descripcion === 'string'
                ? d.descripcion.replace(/<[^>]*>/g, '').replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 255)
                : null,
            productoId: null,
            servicioId: null,
            tipoMembresiaId: null
        };

        switch (tipoItem) {
            case "PRODUCTO":
                detalle.productoId = Number(d.productoId);

                if (!Number.isInteger(detalle.productoId) || detalle.productoId <= 0) {
                    throw new Error("El productoId es obligatorio y debe ser válido");
                }
                if (d.almacenId !== undefined && d.almacenId !== null && d.almacenId !== '') {
                    const idAlmacen = Number(d.almacenId);
                    if (!Number.isInteger(idAlmacen) || idAlmacen <= 0) {
                        throw new Error("El almacenId debe ser un entero positivo válido");
                    }
                    detalle.almacenId = idAlmacen;
                }
                break;

            case "SERVICIO":
                detalle.servicioId = Number(d.servicioId);

                if (!Number.isInteger(detalle.servicioId) || detalle.servicioId <= 0) {
                    throw new Error("El servicioId es obligatorio y debe ser válido");
                }
                break;

            case "MEMBRESIA":
                detalle.tipoMembresiaId = Number(d.tipoMembresiaId);

                if (!Number.isInteger(detalle.tipoMembresiaId) || detalle.tipoMembresiaId <= 0) {
                    throw new Error("El tipoMembresiaId es obligatorio y debe ser válido");
                }
                break;

            default:
                throw new Error(`Tipo de artículo no válido: ${tipoItem}`);
        }

        return detalle;
    });
}

    validar(aperturaCajaId, clienteId, detalleVenta) {
        const aperturaId = Number(aperturaCajaId);
        const idCliente = Number(clienteId);

        if (
            aperturaCajaId === undefined ||
            aperturaCajaId === null ||
            aperturaCajaId === '' ||
            !Number.isInteger(aperturaId) ||
            aperturaId <= 0
        ) {
            throw new Error('La apertura de caja es requerida');
        }

        if (
            clienteId === undefined ||
            clienteId === null ||
            clienteId === '' ||
            !Number.isInteger(idCliente) ||
            idCliente <= 0
        ) {
            throw new Error('El cliente es requerido');
        }

        if (!Array.isArray(detalleVenta) || detalleVenta.length === 0) {
            throw new Error(
                'La venta debe contener al menos un artículo'
            );
        }
    }

    leerId = (valor, entidad = 'venta') => {
        const id = Number(valor);

        if (!Number.isInteger(id) || id <= 0) {
            const error = new Error(
                `El identificador del ${entidad} no es válido`
            );
            error.status = 400;
            throw error;
        }

        return id;
    };

    leerMonto = (valor, nombre) => {
        const n = Number(valor);

        if (valor === undefined || valor === null || valor === '' || !Number.isFinite(n) || n < 0) {
            throw new Error(`El ${nombre} es requerido y debe ser un monto válido`);
        }

    return n;
};

    leerFecha = (valor, nombre) => {
        if (valor === undefined || valor === '') return undefined;
        if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
            const error = new Error(`El ${nombre} no es válido`);
            error.status = 400;
            throw error;
        }

        const [anio, mes, dia] = valor.split('-').map(Number);
        const fecha = new Date(Date.UTC(anio, mes - 1, dia));
        if (
            fecha.getUTCFullYear() !== anio
            || fecha.getUTCMonth() !== mes - 1
            || fecha.getUTCDate() !== dia
        ) {
            const error = new Error(`El ${nombre} no es válido`);
            error.status = 400;
            throw error;
        }

        if (nombre === 'fecha hasta') fecha.setUTCHours(23, 59, 59, 999);
        return fecha;
    };

    sanitizarPago = (pago) => {
        if (!pago || typeof pago !== 'object' || Array.isArray(pago)) return pago;
        const sanitizado = {};
        for (const [clave, valor] of Object.entries(pago)) {
            if (typeof valor === 'string') {
                sanitizado[clave] = valor
                    .replace(/<[^>]*>/g, '')
                    .replace(/[\x00-\x1F\x7F]/g, '')
                    .trim()
                    .slice(0, 255);
            } else {
                sanitizado[clave] = valor;
            }
        }
        return sanitizado;
    };

    validarEntregaQr = async (req, res) => {
        try {
            const { codigo, codigoQr } = req.body ?? {};
            const qr = codigo ?? codigoQr;
            if (!qr || typeof qr !== 'string' || !qr.trim()) {
                throw Object.assign(new Error('El código QR del ticket es requerido'), { status: 400 });
            }

            const resultado = await this.dao.validarEntregaQr(qr.trim(), {
                empresaId: this.obtenerEmpresaId(req),
                sucursalId: this.obtenerSucursalId(req),
            });

            return this.respuestaExito(res, resultado, 'Ticket validado correctamente');
        } catch (error) {
            if ([400, 403, 404, 409].includes(error.status)) {
                return res.status(error.status).json(new ResponseModel(null, 1, error.message, error.status));
            }
            return this.respuestaError(res, error);
        }
    };

    confirmarEntrega = async (req, res) => {
        try {
            const id = this.leerId(req.params.id, 'venta');
            const empleadoId = req.usuario?.empleadoId ?? req.user?.empleadoId ?? null;
            const {
                metodoPagoId,
                codigoMetodoPago,
                montoRecibido,
                referencia,
                folioVoucher,
            } = req.body ?? {};
            const venta = await this.dao.confirmarEntregaVenta(id, {
                empresaId: this.obtenerEmpresaId(req),
                sucursalId: this.obtenerSucursalId(req),
                empleadoId,
                metodoPagoId,
                codigoMetodoPago,
                montoRecibido,
                referencia,
                folioVoucher,
            });
            return this.respuestaExito(res, venta, 'Entrega confirmada correctamente');
        } catch (error) {
            if ([400, 403, 404, 409].includes(error.status)) {
                return res.status(error.status).json(new ResponseModel(null, 1, error.message, error.status));
            }
            return this.respuestaError(res, error);
        }
    };

    sanitizarUuid = (uuid) => {
        if (typeof uuid !== 'string') return undefined;
        const limpio = uuid.trim().replace(/[^a-zA-Z0-9\-_]/g, '').slice(0, 100);
        return limpio.length > 0 ? limpio : undefined;
    };
}

export const ventaController = new VentaController();
