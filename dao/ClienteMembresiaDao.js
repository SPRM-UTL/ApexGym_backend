import { BaseDao, prisma } from './BaseDao.js';


function obtenerFechaMexico() {
    const partes = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date());
    const valores = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
    return `${valores.year}-${valores.month}-${valores.day}`;
}

export class ClienteMembresiaDao extends BaseDao {
    constructor() {
        super('clienteMembresia');
    }

    async asignarEnTransaccion(client, {
        clienteId,
        tipoMembresiaId,
        fechaInicio,
        renovacionAutomatica = false,
        empresaId,
        sucursalId,
    }) {
        const contexto = this.aplicarDatosContexto({}, empresaId, sucursalId);
        const clienteIdNumerico = Number(clienteId);
        const tipoIdNumerico = Number(tipoMembresiaId);
        const tipo = await client.tipoMembresia.findFirst({
            where: {
                id: tipoIdNumerico,
                deletedAt: null,
                ...(contexto.empresaId ? { empresaId: contexto.empresaId } : {}),
                ...(contexto.sucursalId ? { sucursalId: contexto.sucursalId } : {}),
            },
        });
        if (!tipo) throw new Error('El tipo de membresía especificado no existe');

        const buscarOCrearEstado = async (nombre, descripcion) => {
            const where = {
                nombre,
                ...(contexto.empresaId ? { empresaId: contexto.empresaId } : {}),
                ...(contexto.sucursalId ? { sucursalId: contexto.sucursalId } : {}),
            };
            let estado = await client.estadoMembresia.findFirst({ where });
            if (!estado) {
                estado = await client.estadoMembresia.create({
                    data: { ...where, descripcion },
                });
            }
            return estado;
        };

        const estadoVigente = await buscarOCrearEstado('Vigente', 'Membresía activa');
        const estadoVencida = await buscarOCrearEstado('Vencida', 'Membresía vencida');

        const hoyTexto = obtenerFechaMexico();
        const hoy = new Date(`${hoyTexto}T00:00:00.000Z`);
        

        const ultimaMembresia = await client.clienteMembresia.findFirst({
            where: {
                clienteId: clienteIdNumerico,
                deletedAt: null,
                estadoMembresia: {
                    nombre: {
                        in: ['Vigente', 'Activa', 'Programada'],
                    },
                },
                ...(contexto.empresaId ? { empresaId: contexto.empresaId } : {}),
            },
            orderBy: {
                fechaFin: 'desc',
            },
        });

        let fechaInicioTexto = fechaInicio ? String (fechaInicio).split('T')[0] : hoyTexto;

        if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicioTexto)) {
            throw new Error('La fecha de inicio de la membresía no es válida');
        }

        if (fechaInicioTexto < hoyTexto){
            fechaInicioTexto = hoyTexto;
        }
        
        if(ultimaMembresia){
            const ultimaFin = new Date(ultimaMembresia.fechaFin);
            ultimaFin.setUTCHours(0, 0, 0, 0);  


            if (ultimaFin >= hoy){
                const siguienteInicio = new Date(ultimaMembresia.fechaFin)
                siguienteInicio.setUTCDate(
                    siguienteInicio.getUTCDate() + 1
                )
                const siguienteTexto = siguienteInicio
                    .toISOString()
                    .slice(0,10);
                
                if(siguienteTexto > fechaInicioTexto){
                    fechaInicioTexto = siguienteTexto;
                }
            }
        }

        const [anio, mes, dia] = fechaInicioTexto.split('-').map(Number);
        const inicio = new Date(Date.UTC(anio, mes - 1, dia));

        const duracionDias = Number(tipo.duracionDias);

        if(!Number.isInteger(duracionDias) || duracionDias <= 0) {
            throw new Error('La duración del tipo de membresía no es válida');
        }

        const fin = new Date(inicio);

        fin.setUTCDate(
            fin.getUTCDate() + duracionDias -1
        );



        const estadoFinal = fin < hoy ? estadoVencida : estadoVigente
        /** 
        const fechaInicioTexto = typeof fechaInicio === 'string' && fechaInicio.trim()
            ? fechaInicio.split('T')[0]
            : obtenerFechaMexico();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicioTexto)) {
            throw new Error('La fecha de inicio de la membresía no es válida');
        }

        const [anio, mes, dia] = fechaInicioTexto.split('-').map(Number);
        const inicio = new Date(Date.UTC(anio, mes - 1, dia));
        const fin = new Date(inicio);
        fin.setUTCDate(fin.getUTCDate() + Number(tipo.duracionDias));
        if (!Number.isFinite(fin.getTime())) {
            throw new Error('La duración del tipo de membresía no es válida');
        }
        const estadoFinal = fin.toISOString().slice(0, 10) < obtenerFechaMexico()
            ? estadoVencida
            : estadoVigente;

        await client.clienteMembresia.updateMany({
            where: {
                clienteId: clienteIdNumerico,
                estadoMembresiaId: estadoVigente.id,
                deletedAt: null,
                ...(contexto.empresaId ? { empresaId: contexto.empresaId } : {}),
                ...(contexto.sucursalId ? { sucursalId: contexto.sucursalId } : {}),
            },
            data: { estadoMembresiaId: estadoVencida.id },
        });
        **/
        
        return client.clienteMembresia.create({
            data: {
                clienteId: clienteIdNumerico,
                tipoMembresiaId: tipoIdNumerico,
                estadoMembresiaId: estadoFinal.id,
                fechaInicio: inicio,
                fechaFin: fin,
                renovacionAutomatica: Boolean(renovacionAutomatica),
                ...contexto,
            },
            include: {
                tipoMembresia: true,
                estadoMembresia: true,
            },
        });
    }

    async sincronizarEstadosVencidos() {
        try {
            const hoy = new Date(`${obtenerFechaMexico()}T00:00:00.000Z`);

            const vencidas = await this.model.findMany({
                where: {
                    estadoMembresia: { nombre: 'Vigente' },
                    fechaFin: { lt: hoy },
                    deletedAt: null
                },
                include: {
                    tipoMembresia: true
                }
            });

            const cacheEstados = new Map();
            const obtenerEstadoPorEmpresa = async (nombre, empresaId) => {
                const clave = `${nombre}:${empresaId ?? 'global'}`;
                if (cacheEstados.has(clave)) return cacheEstados.get(clave);
                const estado = await prisma.estadoMembresia.findFirst({
                    where: {
                        nombre,
                        ...(empresaId ? { empresaId: Number(empresaId) } : {}),
                    },
                });
                cacheEstados.set(clave, estado);
                return estado;
            };

            for (const item of vencidas) {
                const estadoVencida = await obtenerEstadoPorEmpresa('Vencida', item.empresaId);
                const estadoVigente = await obtenerEstadoPorEmpresa('Vigente', item.empresaId);

                if (item.renovacionAutomatica && item.tipoMembresia && estadoVigente) {
                    if (estadoVencida) {
                        await this.model.update({
                            where: { id: item.id },
                            data: { estadoMembresiaId: estadoVencida.id }
                        });
                    }

                    const nuevaInicio = new Date(item.fechaFin);
                    nuevaInicio.setUTCHours(0, 0, 0, 0);
                    nuevaInicio.setUTCDate(nuevaInicio.getUTCDate() + 1);

                    const nuevaFin = new Date(nuevaInicio);
                    nuevaFin.setUTCDate(
                        nuevaFin.getUTCDate() + Number(item.tipoMembresia.duracionDias) - 1
                    );

                    await this.model.create({
                        data: {
                            clienteId: item.clienteId,
                            tipoMembresiaId: item.tipoMembresiaId,
                            estadoMembresiaId: estadoVigente.id,
                            fechaInicio: nuevaInicio,
                            fechaFin: nuevaFin,
                            renovacionAutomatica: true,
                            empresaId: item.empresaId,
                            sucursalId: item.sucursalId,
                        }
                    });
                } else if (estadoVencida) {
                    await this.model.update({
                        where: { id: item.id },
                        data: { estadoMembresiaId: estadoVencida.id }
                    });
                }
            }
        } catch (error) {
            console.error('Error al sincronizar estados de membresías:', error);
        }
    }

    async getAll(additionalWhere = {}, empresaId = null, sucursalId = null) {
        await this.sincronizarEstadosVencidos();

        return this.model.findMany({
            where: this.aplicarFiltrosContexto(
                {
                    deletedAt: null,
                    ...additionalWhere
                },
                empresaId,
                sucursalId
            ),
            include: {
                cliente: true,
                tipoMembresia: true,
                estadoMembresia: true
            },
            orderBy: {
                fechaInicio: 'desc'
            },
            omit: this.omit
        });
    }

    async getById(id, empresaId = null, sucursalId = null) {
        await this.sincronizarEstadosVencidos();

        return this.model.findFirst({
            where: this.aplicarFiltrosContexto(
                {
                    id: Number(id),
                    deletedAt: null
                },
                empresaId,
                sucursalId
            ),
            include: {
                cliente: true,
                tipoMembresia: true,
                estadoMembresia: true
            },
            omit: this.omit
        });
    }

    async getHistorialPorCliente(clienteId, empresaId = null, sucursalId = null, { omitirSincronizacion = false } = {}) {
        if (!omitirSincronizacion) {
            await this.sincronizarEstadosVencidos();
        }

        return this.model.findMany({
            where: this.aplicarFiltrosContexto(
                {
                    clienteId: Number(clienteId),
                    deletedAt: null
                },
                empresaId,
                sucursalId
            ),
            include: {
                tipoMembresia: true,
                estadoMembresia: true
            },
            orderBy: {
                fechaInicio: 'desc'
            },
            omit: this.omit
        });
    }

    async getActivaPorCliente(clienteId, empresaId = null, sucursalId = null, { omitirSincronizacion = false } = {}) {
        if (!omitirSincronizacion) {
            await this.sincronizarEstadosVencidos();
        }

        const hoy = new Date(`${obtenerFechaMexico()}T00:00:00.000Z`);

        return this.model.findFirst({
            where: this.aplicarFiltrosContexto(
                {
                    clienteId: Number(clienteId),
                    estadoMembresia: {
                        nombre: 'Vigente'
                    },
                    fechaInicio: {
                        lte: hoy
                    },
                    fechaFin: {
                        gte: hoy
                    },
                    deletedAt: null
                },
                empresaId,
                sucursalId
            ),
            include: {
                tipoMembresia: true,
                estadoMembresia: true
            },
            orderBy: {
                fechaInicio: 'desc'
            },
            omit: this.omit
        });
    }

    async getProgramadasPorCliente(clienteId, empresaId = null, sucursalId = null, { omitirSincronizacion = false } = {}) {
        if (!omitirSincronizacion) {
            await this.sincronizarEstadosVencidos();
        }

        const hoy = new Date(`${obtenerFechaMexico()}T00:00:00.000Z`);

        return this.model.findMany({
            where: this.aplicarFiltrosContexto(
                {
                    clienteId: Number(clienteId),
                    estadoMembresia: {
                        nombre: 'Vigente'
                    },
                    fechaInicio: {
                        gt: hoy
                    },
                    deletedAt: null
                },
                empresaId,
                sucursalId
            ),
            include: {
                tipoMembresia: true,
                estadoMembresia: true
            },
            orderBy: {
                fechaInicio: 'asc'
            },
            omit: this.omit
        });
    }
}

export const clienteMembresiaDao = new ClienteMembresiaDao();
