import crypto from 'crypto';
import { asistenciaDao } from '../dao/AsistenciaDao.js';
import { clienteDao } from '../dao/ClienteDao.js';
import { clienteMembresiaDao } from '../dao/ClienteMembresiaDao.js';
import { BaseController } from './BaseController.js';
import { esEscaneoDesdeAndroid, notificarRevisionQr } from '../services/notificacionesQr.js';

const QR_SECRET = process.env.QR_SECRET || process.env.JWT_SECRET || 'apexgym-qr-signing-key-2026';
const QR_TTL_MS = 15 * 60 * 1000;

function generarCodigoQrUnico() {
    return `APX-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

function firmarPayloadQr(codigoQr, expiraMs) {
    const base = `APEXGYM|${codigoQr}|${expiraMs}`;
    const firma = crypto.createHmac('sha256', QR_SECRET).update(base).digest('hex').slice(0, 16).toUpperCase();
    return `${base}|${firma}`;
}

function verificarPayloadQr(rawQr) {
    const texto = String(rawQr ?? '').trim();
    if (!texto) throw new Error('Código QR vacío');

    if (texto.toUpperCase().startsWith('APEXGYM-TICKET|')) {
        throw new Error('Este código corresponde a un ticket de compra/entrega. Para validarlo o cobrarlo usa el módulo Entregas QR.');
    }

    if (texto.startsWith('APEXGYM|')) {
        const partes = texto.split('|');
        if (partes.length !== 4) throw new Error('Formato de código QR no válido');
        const [, codigoQr, expiraStr, firmaRecibida] = partes;
        const expiraMs = Number(expiraStr);
        if (!codigoQr || !Number.isFinite(expiraMs)) {
            throw new Error('Formato de código QR no válido');
        }
        const esperado = firmarPayloadQr(codigoQr, expiraMs).split('|')[3];
        if (firmaRecibida !== esperado) {
            throw new Error('Código QR inválido o alterado');
        }
        if (Date.now() > expiraMs) {
            throw new Error('El código QR expiró. Pide al cliente actualizar su pase QR.');
        }
        return codigoQr;
    }

    if (/^APX-[A-F0-9]{8,32}$/i.test(texto)) {
        return texto.toUpperCase();
    }

    throw new Error('El código escaneado no corresponde a un pase de ApexGym');
}

function obtenerFechaHoyMexicoDate() {
    const partes = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date());
    const valores = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
    return new Date(`${valores.year}-${valores.month}-${valores.day}T00:00:00.000Z`);
}

function formatearFechaCortaUtc(fecha) {
    if (!fecha) return null;
    const f = new Date(fecha);
    if (Number.isNaN(f.getTime())) return null;
    const d = String(f.getUTCDate()).padStart(2, '0');
    const m = String(f.getUTCMonth() + 1).padStart(2, '0');
    const y = f.getUTCFullYear();
    return `${d}/${m}/${y}`;
}

function calcularDiasRestantesFecha(fechaFin) {
    if (!fechaFin) return 0;
    const fin = new Date(fechaFin);
    if (Number.isNaN(fin.getTime())) return 0;
    const hoyUtc = obtenerFechaHoyMexicoDate().getTime();
    const finUtc = Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), fin.getUTCDate());
    return Math.max(0, Math.round((finUtc - hoyUtc) / (1000 * 60 * 60 * 24)));
}

export class AsistenciaController extends BaseController {
    constructor({
        dao = asistenciaDao,
        clientes = clienteDao,
        membresias = clienteMembresiaDao,
        notificarQr = notificarRevisionQr,
    } = {}) {
        super(dao);
        this.clienteDao = clientes;
        this.clienteMembresiaDao = membresias;
        this.notificarQr = notificarQr;
    }

    _resolverMensajeSinActiva = async (clienteId, empresaId = null) => {
        const programadas = typeof this.clienteMembresiaDao.getProgramadasPorCliente === 'function'
            ? await this.clienteMembresiaDao.getProgramadasPorCliente(clienteId, empresaId, null)
            : [];

        if (Array.isArray(programadas) && programadas.length > 0) {
            const proxima = programadas[0];
            const inicioTxt = formatearFechaCortaUtc(proxima?.fechaInicio);
            return {
                estadoAcceso: 'PROGRAMADA',
                membresiaReferencia: proxima,
                membresiasProgramadas: programadas,
                mensaje: inicioTxt
                    ? `Membresía programada · Inicia el ${inicioTxt}`
                    : 'Membresía programada próxima a iniciar',
            };
        }

        const historial = await this.clienteMembresiaDao.getHistorialPorCliente(clienteId, empresaId, null);
        const hoyMs = obtenerFechaHoyMexicoDate().getTime();
        const historialPrevio = Array.isArray(historial)
            ? historial.filter((item) => {
                  if (!item?.fechaInicio) return true;
                  const ini = new Date(item.fechaInicio);
                  if (Number.isNaN(ini.getTime())) return true;
                  const iniMs = Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth(), ini.getUTCDate());
                  return iniMs <= hoyMs;
              })
            : [];
        const ultima = historialPrevio.length > 0 ? historialPrevio[0] : null;
        const estadoNombre = String(ultima?.estadoMembresia?.nombre ?? '').trim().toLowerCase();

        if (!ultima) {
            return {
                estadoAcceso: 'SIN_MEMBRESIA',
                membresiaReferencia: null,
                membresiasProgramadas: [],
                mensaje: 'Sin membresía activa asignada',
            };
        }

        if (estadoNombre === 'cancelada') {
            return {
                estadoAcceso: 'CANCELADA',
                membresiaReferencia: ultima,
                membresiasProgramadas: [],
                mensaje: 'Membresía cancelada',
            };
        }

        const finTxt = formatearFechaCortaUtc(ultima.fechaFin);
        return {
            estadoAcceso: 'VENCIDA',
            membresiaReferencia: ultima,
            membresiasProgramadas: [],
            mensaje: finTxt ? `Membresía vencida el ${finTxt}` : 'Sin membresía activa asignada',
        };
    };

    _construirRespuestaMiQr = async (usuarioId, regenerar = false) => {
        let cliente = await this.clienteDao.getByUser(usuarioId);
        if (!cliente) {
            throw new Error('No se encontró un perfil de cliente asociado a tu cuenta');
        }

        if (regenerar || !cliente.codigoQr) {
            const nuevoCodigo = generarCodigoQrUnico();
            cliente = await this.clienteDao.actualizarCodigoQr(cliente.id, nuevoCodigo);
        }

        const [membresiaActiva, programadasActivas] = await Promise.all([
            this.clienteMembresiaDao.getActivaPorCliente(cliente.id, cliente.empresaId ?? null, null),
            typeof this.clienteMembresiaDao.getProgramadasPorCliente === 'function'
                ? this.clienteMembresiaDao.getProgramadasPorCliente(cliente.id, cliente.empresaId ?? null, null)
                : Promise.resolve([]),
        ]);
        let membresia = membresiaActiva;
        const vigente = Boolean(membresiaActiva);
        let estadoAcceso = vigente ? 'VIGENTE' : 'SIN_MEMBRESIA';
        let membresiasProgramadas = Array.isArray(programadasActivas) ? programadasActivas : [];
        let mensaje = 'Membresía vigente';

        if (!membresiaActiva) {
            const resuelto = await this._resolverMensajeSinActiva(cliente.id, cliente.empresaId ?? null);
            membresia = resuelto.membresiaReferencia;
            estadoAcceso = resuelto.estadoAcceso;
            membresiasProgramadas = resuelto.membresiasProgramadas;
            mensaje = resuelto.mensaje;
        }

        const expiraMs = Date.now() + QR_TTL_MS;
        const qrPayload = firmarPayloadQr(cliente.codigoQr, expiraMs);

        return {
            codigoQr: cliente.codigoQr,
            qrPayload,
            expiraEn: new Date(expiraMs).toISOString(),
            vigente,
            estadoAcceso,
            diasRestantes: vigente ? calcularDiasRestantesFecha(membresia?.fechaFin) : 0,
            mensaje,
            cliente,
            membresia,
            membresiasProgramadas,
        };
    };

    /** GET /api/asistencias/mi-qr */
    obtenerMiQr = async (req, res) => {
        try {
            const usuarioId = req.usuario?.id ?? req.user?.id;
            const data = await this._construirRespuestaMiQr(usuarioId, false);
            return this.respuestaExito(res, data, 'Pase QR obtenido correctamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /** POST /api/asistencias/mi-qr/regenerar */
    regenerarMiQr = async (req, res) => {
        try {
            const usuarioId = req.usuario?.id ?? req.user?.id;
            const data = await this._construirRespuestaMiQr(usuarioId, true);
            return this.respuestaExito(res, data, 'Código QR regenerado correctamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /** POST /api/asistencias/validar-qr */
    validarQr = async (req, res) => {
        try {
            const { qr, registrar = false, observaciones = null } = req.body ?? {};
            const codigoQr = verificarPayloadQr(qr);

            const cliente = await this.clienteDao.getByCodigoQr(codigoQr);
            if (!cliente) {
                return this.respuestaNoEncontrado(res, 'No se encontró ningún cliente asociado a este código QR');
            }

            const scannerUsuarioId = req.usuario?.id ?? req.user?.id ?? null;
            const empresaId = req.usuario?.empresaId ?? req.user?.empresaId ?? cliente.empresaId ?? 1;
            const sucursalId = req.usuario?.sucursalId ?? req.user?.sucursalId ?? cliente.sucursalId ?? null;
            const desdeAndroid = esEscaneoDesdeAndroid(req);

            const membresiaActiva = await this.clienteMembresiaDao.getActivaPorCliente(cliente.id, empresaId, null);
            if (!membresiaActiva) {
                const resuelto = await this._resolverMensajeSinActiva(cliente.id, empresaId);
                const ultima = resuelto.membresiaReferencia;
                const mensajeDetalle = resuelto.mensaje;

                await this.notificarQr({
                    cliente,
                    acceso: false,
                    mensajeDetalle,
                    membresia: ultima,
                    diasRestantes: 0,
                    scannerUsuarioId,
                    empresaId,
                    sucursalId,
                    desdeAndroid,
                });

                return this.respuestaExito(
                    res,
                    {
                        acceso: false,
                        codigo: resuelto.estadoAcceso === 'PROGRAMADA' ? 'MEMBRESIA_PROGRAMADA' : 'MEMBRESIA_NO_VIGENTE',
                        estadoAcceso: resuelto.estadoAcceso,
                        cliente,
                        membresia: ultima,
                        diasRestantes: 0,
                        fechaExpiracion: ultima?.fechaFin ?? null,
                        mensaje: mensajeDetalle,
                    },
                    `Acceso denegado: ${mensajeDetalle}`
                );
            }

            let asistencia = null;
            if (registrar) {
                asistencia = await this.dao.create({
                    clienteId: cliente.id,
                    clienteMembresiaId: membresiaActiva.id,
                    observaciones: observaciones ? observaciones.trim() : 'Ingreso por escaneo QR',
                    fechaHora: new Date()
                });
            }

            const diasRestantes = calcularDiasRestantesFecha(membresiaActiva.fechaFin);
            await this.notificarQr({
                cliente,
                acceso: true,
                mensajeDetalle: registrar ? 'Acceso registrado correctamente' : 'Membresía vigente - Listo para registrar entrada',
                membresia: membresiaActiva,
                diasRestantes,
                scannerUsuarioId,
                empresaId,
                sucursalId,
                desdeAndroid,
            });

            return this.respuestaExito(
                res,
                {
                    acceso: true,
                    codigo: 'ACCESO_AUTORIZADO',
                    cliente,
                    membresia: membresiaActiva,
                    asistencia,
                    diasRestantes,
                    fechaExpiracion: membresiaActiva.fechaFin,
                    mensaje: registrar ? 'Acceso Autorizado y Registrado' : 'Membresía vigente - Listo para registrar entrada',
                },
                registrar ? 'Acceso autorizado y asistencia registrada' : 'Código QR validado correctamente'
            );
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * POST /api/asistencias/escanear-acceso
     * Valida y registra en un solo paso mediante código QR, código APX, o ID de socio (#00042 o 42).
     * Body: { codigo, observaciones? }
     */
    escanearAcceso = async (req, res) => {
        try {
            const { codigo, observaciones } = req.body ?? {};
            const texto = String(codigo ?? '').trim();
            if (!texto) {
                throw new Error('Debe proporcionar un código QR o número de socio');
            }

            let cliente = null;

            // 1. Si es formato de QR firmado o APX-...
            if (texto.startsWith('APEXGYM|') || /^APX-/i.test(texto)) {
                try {
                    const codigoQrLimpio = verificarPayloadQr(texto);
                    cliente = await this.clienteDao.getByCodigoQr(codigoQrLimpio);
                } catch (qrErr) {
                    return res.status(400).json({
                        responseFlag: 1,
                        message: qrErr.message || 'Código QR no válido o expirado'
                    });
                }
            }

            // 2. Si no se encontró por QR o es un ID/código de socio (ej. #00042, 42)
            if (!cliente) {
                const idLimpio = Number(texto.replace('#', ''));
                if (Number.isSafeInteger(idLimpio) && idLimpio > 0) {
                    cliente = await this.clienteDao.getById(idLimpio);
                }
            }

            // 3. Intento adicional por coincidencia exacta de codigoQr almacenado
            if (!cliente) {
                cliente = await this.clienteDao.getByCodigoQr(texto);
            }

            if (!cliente) {
                return res.status(404).json({
                    responseFlag: 1,
                    message: `No se encontró ningún socio con el identificador "${texto}".`
                });
            }

            const scannerUsuarioId = req.usuario?.id ?? req.user?.id ?? null;
            const empresaId = req.usuario?.empresaId ?? req.user?.empresaId ?? cliente.empresaId ?? 1;
            const sucursalId = req.usuario?.sucursalId ?? req.user?.sucursalId ?? cliente.sucursalId ?? null;
            const desdeAndroid = esEscaneoDesdeAndroid(req);

            // Validar vigencia
            const membresiaActiva = await this.clienteMembresiaDao.getActivaPorCliente(cliente.id, empresaId, null);

            if (!membresiaActiva) {
                const resuelto = await this._resolverMensajeSinActiva(cliente.id, empresaId);
                const ultima = resuelto.membresiaReferencia;
                const mensajeDetalle = resuelto.mensaje;

                await this.notificarQr({
                    cliente,
                    acceso: false,
                    mensajeDetalle,
                    membresia: ultima,
                    diasRestantes: 0,
                    scannerUsuarioId,
                    empresaId,
                    sucursalId,
                    desdeAndroid,
                });

                return res.status(200).json({
                    responseFlag: 0,
                    data: {
                        acceso: false,
                        codigo: resuelto.estadoAcceso === 'PROGRAMADA' ? 'MEMBRESIA_PROGRAMADA' : 'MEMBRESIA_NO_VIGENTE',
                        estadoAcceso: resuelto.estadoAcceso,
                        cliente,
                        membresia: ultima,
                        diasRestantes: 0,
                        fechaExpiracion: ultima?.fechaFin ?? null,
                        mensaje: mensajeDetalle,
                    },
                    message: `Acceso denegado: ${mensajeDetalle}`
                });
            }

            // Registrar asistencia de inmediato
            const asistencia = await this.dao.create({
                clienteId: cliente.id,
                clienteMembresiaId: membresiaActiva.id,
                observaciones: observaciones ? observaciones.trim() : 'Ingreso por escaneo rápido',
                fechaHora: new Date()
            });

            const asistenciaCompleta = await this.dao.getById(asistencia.id);
            const diasRestantes = calcularDiasRestantesFecha(membresiaActiva.fechaFin);

            await this.notificarQr({
                cliente,
                acceso: true,
                mensajeDetalle: 'Acceso registrado correctamente',
                membresia: membresiaActiva,
                diasRestantes,
                scannerUsuarioId,
                empresaId,
                sucursalId,
                desdeAndroid,
            });

            return res.status(200).json({
                responseFlag: 0,
                data: {
                    acceso: true,
                    codigo: 'ACCESO_AUTORIZADO',
                    cliente,
                    membresia: membresiaActiva,
                    asistencia: asistenciaCompleta,
                    diasRestantes,
                    fechaExpiracion: membresiaActiva.fechaFin,
                    mensaje: 'Acceso Autorizado - Membresía Vigente',
                },
                message: 'Acceso autorizado y registrado'
            });
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * GET /api/asistencias/buscar-cliente?q=termino
     * Busca clientes por nombre para el flujo de recepción.
     */
    buscarCliente = async (req, res) => {
        try {
            const termino = (req.query.q || '').trim();
            if (!termino || termino.length < 2) {
                return this.respuestaExito(res, [], 'Ingresa al menos 2 caracteres para buscar');
            }
            const clientes = await this.clienteDao.buscarPorNombre(termino, {
                empresaId: this.obtenerEmpresaId(req),
                sucursalId: this.obtenerSucursalId(req),
            });
            return this.respuestaExito(res, clientes, 'Clientes encontrados');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * POST /api/asistencias/validar-y-registrar
     * Valida la membresía del cliente y registra el acceso si está vigente.
     * Body: { clienteId, observaciones? }
     */
    validarYRegistrar = async (req, res) => {
        try {
            const { clienteId, observaciones } = req.body;

            if (!clienteId) {
                throw new Error('El clienteId es requerido');
            }

            // 1. Verificar que el cliente existe con sus datos completos y usuario
            const cliente = await this.clienteDao.getById(Number(clienteId));
            if (!cliente) {
                return this.respuestaNoEncontrado(res, 'Cliente no encontrado');
            }

            // 2. Verificar vigencia de membresía
            // getActivaPorCliente también sincroniza las membresías vencidas en BD
            const membresiaActiva = await this.clienteMembresiaDao.getActivaPorCliente(Number(clienteId), cliente.empresaId ?? null, null);

            if (!membresiaActiva) {
                const resuelto = await this._resolverMensajeSinActiva(Number(clienteId), cliente.empresaId ?? null);
                const ultimaMembresia = resuelto.membresiaReferencia;
                const mensajeExplicativo = resuelto.mensaje;

                const response = {
                    acceso: false,
                    codigo: resuelto.estadoAcceso === 'PROGRAMADA' ? 'MEMBRESIA_PROGRAMADA' : 'MEMBRESIA_NO_VIGENTE',
                    estadoAcceso: resuelto.estadoAcceso,
                    cliente,
                    membresia: ultimaMembresia,
                    mensaje: mensajeExplicativo
                };

                return res.status(400).json({
                    data: response,
                    statusCode: 400,
                    message: `Acceso denegado: ${mensajeExplicativo}`,
                    responseFlag: 1
                });
            }

            // 3. Registrar la asistencia
            const asistencia = await this.dao.create({
                clienteId: Number(clienteId),
                clienteMembresiaId: membresiaActiva.id,
                observaciones: observaciones ? observaciones.trim() : null,
                fechaHora: new Date()
            });

            // 4. Obtener asistencia completa con relaciones para la respuesta
            const asistenciaCompleta = await this.dao.getById(asistencia.id);

            // Calcular días restantes de vigencia
            const diasRestantes = calcularDiasRestantesFecha(membresiaActiva.fechaFin);

            const response = {
                acceso: true,
                codigo: 'ACCESO_AUTORIZADO',
                cliente,
                membresia: membresiaActiva,
                asistencia: asistenciaCompleta,
                diasRestantes,
                fechaExpiracion: membresiaActiva.fechaFin,
                mensaje: 'Acceso autorizado - Membresía Vigente'
            };

            return this.respuestaExito(res, response, 'Acceso autorizado y asistencia registrada');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * GET /api/asistencias/cliente/:clienteId
     * Historial de entradas de un cliente con paginación.
     * Query: ?limite=20&pagina=1
     */
    historialPorCliente = async (req, res) => {
        try {
            const clienteId = Number(req.params.clienteId);
            if (isNaN(clienteId)) throw new Error('ID de cliente no válido');

            const limite = Number(req.query.limite) || 20;
            const pagina = Number(req.query.pagina) || 1;

            const resultado = await this.dao.obtenerHistorialPorCliente(clienteId, {
                limite,
                pagina,
                empresaId: this.obtenerEmpresaId(req),
                sucursalId: this.obtenerSucursalId(req),
            });
            return this.respuestaExito(res, resultado, 'Historial obtenido exitosamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * GET /api/asistencias/hoy
     * Todos los ingresos del día actual y conteo total (aforo).
     * Query opcional: ?fecha=YYYY-MM-DD para consultar otro día
     */
    obtenerHoy = async (req, res) => {
        try {
            const fecha = req.query.fecha || null;
            const asistencias = await this.dao.obtenerAsistenciasDelDia(fecha, {
                empresaId: this.obtenerEmpresaId(req),
                sucursalId: this.obtenerSucursalId(req),
            });
            return this.respuestaExito(res, {
                total: asistencias.length,
                asistencias
            }, 'Asistencias del día obtenidas');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };

    /**
     * DELETE /api/asistencias/:id
     * Eliminación lógica de una asistencia.
     */
    eliminar = async (req, res) => {
        try {
            const registro = await this.dao.delete(Number(req.params.id));
            return this.respuestaExito(res, registro, 'Asistencia eliminada correctamente');
        } catch (error) {
            return this.respuestaError(res, error);
        }
    };
}

export const asistenciaController = new AsistenciaController();
