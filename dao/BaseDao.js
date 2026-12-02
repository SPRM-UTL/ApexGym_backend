import 'dotenv/config';
import pkg from '@prisma/client';
const { PrismaClient } = pkg;
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import mariadb from 'mariadb';
import { contextStorage } from '../middleware/contextoMiddleware.js';
import { PrismaTiDBServerless } from '../utils/tidbServerlessAdapter.js';

export function esEntornoCloudflareWorkers() {
    return typeof WebSocketPair !== 'undefined';
}

export function crearConfiguracionDbLocal(envSource = process.env) {
    let host = (envSource?.DB_HOST || '').trim();
    let port = Number(envSource?.DB_PORT);
    let user = (envSource?.DB_USER || '').trim();
    let password = envSource?.DB_PASSWORD || '';
    let database = (envSource?.DB_NAME || '').trim();

    if ((!host || !user || !database) && envSource?.DATABASE_URL) {
        try {
            const parsed = new URL(envSource.DATABASE_URL);
            host = host || parsed.hostname;
            port = Number.isFinite(port) && port > 0 ? port : Number(parsed.port || 3306);
            user = user || decodeURIComponent(parsed.username);
            password = password || decodeURIComponent(parsed.password);
            database = database || decodeURIComponent(parsed.pathname.replace(/^\//, ''));
        } catch {
            // Mantener valores actuales si DATABASE_URL no es parseable
        }
    }

    const esRemoto = Boolean(host && !['localhost', '127.0.0.1'].includes(host));

    return {
        host,
        port: Number.isFinite(port) && port > 0 ? port : 3306,
        user,
        password,
        database,
        allowPublicKeyRetrieval: true,
        connectTimeout: 10000,
        ssl: esRemoto
            ? {
                  minVersion: 'TLSv1.2',
                  servername: host,
                  rejectUnauthorized: false,
              }
            : undefined,
    };
}

// En Cloudflare Workers no se debe abrir un pool TCP en top-level (global scope).
export const pool = esEntornoCloudflareWorkers()
    ? { end: async () => {} }
    : mariadb.createPool(crearConfiguracionDbLocal());

if (!esEntornoCloudflareWorkers() && typeof pool?.on === 'function') {
    pool.on('error', (error) => {
        console.error('[DB Pool Error]:', error?.cause?.message || error?.message || error);
    });
}

const prismaLocal = esEntornoCloudflareWorkers()
    ? null
    : new PrismaClient({ adapter: new PrismaMariaDb(pool) });

function resolverConfigTiDBServerless(envSource, overrideConfig) {
    if (overrideConfig) {
        return overrideConfig;
    }

    const host = (envSource?.DB_HOST || process.env.DB_HOST || '').trim();
    const username = (envSource?.DB_USER || process.env.DB_USER || '').trim();
    const password = envSource?.DB_PASSWORD || process.env.DB_PASSWORD || '';
    const database = (envSource?.DB_NAME || process.env.DB_NAME || '').trim();
    const url = (envSource?.DATABASE_URL || process.env.DATABASE_URL || '').trim();

    if (host && username && password && database) {
        return { host, username, password, database };
    }
    if (url) {
        return { url };
    }

    throw new Error(
        'Faltan credenciales de TiDB en el Worker. Configura DB_HOST, DB_USER, DB_PASSWORD y DB_NAME (o DATABASE_URL) en Variables and Secrets.'
    );
}

let prismaWorkerSingleton = null;

/**
 * Obtiene (o crea de forma perezosa una sola vez por isolate) la instancia de PrismaClient
 * para Cloudflare Workers sobre @tidbcloud/serverless (HTTPS stateless).
 * Reutilizar la instancia evita recompilar el motor WASM de Prisma en cada request (error 1102).
 */
export async function crearPrismaParaRequest(overrideConfig) {
    if (!overrideConfig && prismaWorkerSingleton) {
        return prismaWorkerSingleton;
    }

    let envSource = null;
    if (!overrideConfig && esEntornoCloudflareWorkers()) {
        const { env } = await import('cloudflare:workers');
        envSource = env;
    }

    const tidbConfig = resolverConfigTiDBServerless(envSource, overrideConfig);
    const adapter = new PrismaTiDBServerless(tidbConfig);
    const cliente = new PrismaClient({
        adapter,
        transactionOptions: {
            maxWait: 10000,
            timeout: 15000,
        },
    });

    if (!overrideConfig) {
        prismaWorkerSingleton = cliente;
    }
    return cliente;
}

export function obtenerPrismaActual() {
    const store = contextStorage.getStore();
    if (store?.prisma) {
        return store.prisma;
    }
    if (prismaLocal) {
        return prismaLocal;
    }
    throw new Error(
        'No hay una instancia de Prisma activa en el contexto del request. Verifica que contextoMiddleware esté registrado.'
    );
}

function crearProxyDelegadoModelo(prop) {
    return new Proxy(function () {}, {
        get(_target, methodProp) {
            if (methodProp === 'then' || typeof methodProp === 'symbol') {
                return undefined;
            }
            const cliente = obtenerPrismaActual();
            const delegado = cliente[prop];
            if (delegado === null || delegado === undefined) {
                return undefined;
            }
            const valor = delegado[methodProp];
            return typeof valor === 'function' ? valor.bind(delegado) : valor;
        },
        apply(_target, _thisArg, args) {
            const cliente = obtenerPrismaActual();
            const fn = cliente[prop];
            if (typeof fn !== 'function') {
                throw new TypeError(`prisma.${String(prop)} no es una función`);
            }
            return fn.apply(cliente, args);
        },
    });
}

export const prisma = new Proxy(
    {},
    {
        get(_target, prop) {
            if (prop === 'then' || typeof prop === 'symbol') {
                return undefined;
            }
            const store = contextStorage.getStore();
            const clienteActivo = store?.prisma ?? prismaLocal;
            if (clienteActivo) {
                const valor = clienteActivo[prop];
                return typeof valor === 'function' ? valor.bind(clienteActivo) : valor;
            }
            // En Cloudflare Workers al importar módulos (top-level) aún no hay request activo:
            // devolvemos un delegado perezoso que resuelve el cliente del request al ejecutarse.
            return crearProxyDelegadoModelo(prop);
        },
        has(_target, prop) {
            const store = contextStorage.getStore();
            const clienteActivo = store?.prisma ?? prismaLocal;
            return clienteActivo ? prop in clienteActivo : typeof prop === 'string';
        },
        ownKeys() {
            const store = contextStorage.getStore();
            const clienteActivo = store?.prisma ?? prismaLocal;
            return clienteActivo ? Reflect.ownKeys(clienteActivo) : [];
        },
        getOwnPropertyDescriptor(_target, prop) {
            const store = contextStorage.getStore();
            const clienteActivo = store?.prisma ?? prismaLocal;
            return clienteActivo ? Reflect.getOwnPropertyDescriptor(clienteActivo, prop) : undefined;
        },
    }
);

const MODELOS_SIN_EMPRESA = new Set([
    'empresa',
    'token',
    'seccion',
    'modulo',
    'accion',
    'permiso',
    'rolPermiso',
    'usuarioRol',
    'usuarioPermiso',
]);

const MODELOS_SIN_SUCURSAL = new Set([
    'empresa',
    'sucursal',
    'usuario',
    'token',
    'seccion',
    'modulo',
    'accion',
    'permiso',
    'rol',
    'rolPermiso',
    'usuarioRol',
    'usuarioPermiso',
    'venta',
    'devolucion',
    'detalleVenta',
    'devolucionDetalle',
    'dispositivo',
    'folioVenta',
]);

export class BaseDao {
    /**
     * @param {string} modelName - Nombre del modelo Prisma
     * @param {object} [configuracion] - Opciones de configuración del DAO ({ omit, useEmpresa, useSucursal })
     */
    constructor(modelName, configuracion = {}) {
        const normalizedModelName =
            typeof modelName === 'string' && modelName.length > 0
                ? modelName.charAt(0).toLowerCase() + modelName.slice(1)
                : modelName;

        this._rawModelName = modelName;
        this.modelName = normalizedModelName;
        this._prismaOverride = undefined;
        this._modelOverride = undefined;

        // Por defecto true en modelos operativos; false en catálogos RBAC globales
        this.useEmpresa =
            configuracion.useEmpresa !== undefined
                ? Boolean(configuracion.useEmpresa)
                : !MODELOS_SIN_EMPRESA.has(normalizedModelName);

        // Por defecto true en los 23 modelos operativos con sucursal; false en empresa, sucursal, usuario y RBAC
        this.useSucursal =
            configuracion.useSucursal !== undefined
                ? Boolean(configuracion.useSucursal)
                : !MODELOS_SIN_SUCURSAL.has(normalizedModelName);

        // Omisión automática de campos delicados / auditoría
        this.omit = {
            createdAt: true,
            updatedAt: true,
            deletedAt: true,
            ...(configuracion.omit || {}),
        };
    }

    get prisma() {
        return this._prismaOverride ?? obtenerPrismaActual();
    }

    set prisma(value) {
        this._prismaOverride = value;
    }

    get model() {
        if (this._modelOverride !== undefined) {
            return this._modelOverride;
        }
        const cliente = this.prisma;
        return cliente[this._rawModelName] || cliente[this.modelName];
    }

    set model(value) {
        this._modelOverride = value;
    }

    obtenerContextoActual() {
        const store = contextStorage.getStore();
        return {
            empresaId: store?.empresaId ?? 1,
            sucursalId: store && 'sucursalId' in store ? store.sucursalId : 1,
        };
    }

    resolverEmpresaId(empresaId) {
        if (empresaId !== undefined && empresaId !== null) {
            const parsed = Number(empresaId);
            return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
        }
        return this.obtenerContextoActual().empresaId;
    }

    resolverSucursalId(sucursalId) {
        if (sucursalId === 'todas' || sucursalId === null) {
            return null; // No filtrar por sucursal específica
        }
        if (sucursalId !== undefined) {
            const parsed = Number(sucursalId);
            return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
        }
        const ctxSucursal = this.obtenerContextoActual().sucursalId;
        return ctxSucursal !== null ? ctxSucursal : 1;
    }

    aplicarFiltrosContexto(where = {}, empresaId, sucursalId) {
        const resultado = { ...where };

        if (this.useEmpresa && resultado.empresaId === undefined) {
            resultado.empresaId = this.resolverEmpresaId(empresaId);
        }

        if (this.useSucursal && resultado.sucursalId === undefined) {
            const sId = this.resolverSucursalId(sucursalId);
            if (sId !== null) {
                resultado.sucursalId = sId;
            }
        }

        return resultado;
    }

    // Alias retrocompatible
    aplicarFiltroEmpresa(where = {}, empresaId, sucursalId) {
        return this.aplicarFiltrosContexto(where, empresaId, sucursalId);
    }

    aplicarDatosContexto(data = {}, empresaId, sucursalId) {
        if (!data || typeof data !== 'object') {
            return data;
        }
        const resultado = { ...data };

        if (this.useEmpresa && resultado.empresaId === undefined) {
            resultado.empresaId = this.resolverEmpresaId(empresaId);
        }

        if (this.useSucursal && resultado.sucursalId === undefined) {
            const sId = this.resolverSucursalId(sucursalId) ?? 1;
            resultado.sucursalId = sId;
        }

        return resultado;
    }

    // Alias retrocompatible
    aplicarDatosEmpresa(data = {}, empresaId, sucursalId) {
        return this.aplicarDatosContexto(data, empresaId, sucursalId);
    }

    async getAll(additionalWhere = {}, additionalOrderBy = { id: 'desc' }, empresaId, sucursalId) {
        return this.model.findMany({
            where: this.aplicarFiltrosContexto(
                {
                    deletedAt: null,
                    ...additionalWhere,
                },
                empresaId,
                sucursalId
            ),
            orderBy: additionalOrderBy,
            omit: this.omit,
        });
    }

    async getById(id, empresaId, sucursalId) {
        return this.model.findFirst({
            where: this.aplicarFiltrosContexto(
                {
                    id: Number(id),
                    deletedAt: null,
                },
                empresaId,
                sucursalId
            ),
            omit: this.omit,
        });
    }

    async create(data, empresaId, sucursalId) {
        return this.model.create({
            data: this.aplicarDatosContexto(data, empresaId, sucursalId),
            omit: this.omit,
        });
    }

    async update(id, data, empresaId, sucursalId) {
        const payload = { ...data };
        if (this.useEmpresa && payload.empresaId === undefined && empresaId !== undefined) {
            payload.empresaId = this.resolverEmpresaId(empresaId);
        }
        if (this.useSucursal && payload.sucursalId === undefined && sucursalId !== undefined && sucursalId !== null && sucursalId !== 'todas') {
            payload.sucursalId = this.resolverSucursalId(sucursalId);
        }

        return this.model.update({
            where: {
                id: Number(id),
            },
            data: payload,
            omit: this.omit,
        });
    }

    async delete(id) {
        return this.model.update({
            where: {
                id: Number(id),
            },
            data: {
                deletedAt: new Date(),
            },
        });
    }
}
