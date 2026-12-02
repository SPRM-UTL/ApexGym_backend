import {
    debeNotificarActividadEmpleado,
    notificarActividadEmpleado,
} from '../services/notificacionesActividadEmpleado.js';
import { contextStorage, workerExecutionStorage } from './contextoMiddleware.js';

let cfWaitUntil = null;
if (typeof WebSocketPair !== 'undefined') {
    try {
        const cfWorkers = await import('cloudflare:workers');
        if (typeof cfWorkers?.waitUntil === 'function') {
            cfWaitUntil = cfWorkers.waitUntil;
        }
    } catch {
        cfWaitUntil = null;
    }
}

/**
 * Crea un middleware Express que registra actividad de empleados desde Android
 * tras completarse una mutación exitosa (2xx) sin bloquear la respuesta HTTP.
 * En Cloudflare Workers registra la promesa en waitUntil() para evitar que
 * el runtime la cancele al entregar la respuesta.
 */
export function crearActividadEmpleadoMiddleware({
    notificar = notificarActividadEmpleado,
} = {}) {
    return function actividadEmpleadoMiddleware(req, res, next) {
        const storeInicial = contextStorage.getStore();
        const workerCtx = workerExecutionStorage.getStore()?.ctx ?? null;

        res.on('finish', () => {
            const ruta = req.originalUrl
                ? String(req.originalUrl).split('?')[0]
                : `${req.baseUrl || ''}${req.path || ''}`;
            const usuario = req.usuario ?? req.user ?? null;

            if (!debeNotificarActividadEmpleado({
                method: req.method,
                path: ruta,
                statusCode: res.statusCode,
                headers: req.headers,
                body: req.body,
                usuario,
            })) {
                return;
            }

            const empresaId = Number(req.headers?.['x-empresa-id'] ?? usuario?.empresaId ?? 1) || 1;
            const rawSucursal = req.headers?.['x-sucursal-id'] ?? req.query?.sucursalId ?? usuario?.sucursalId;
            const sucursalId = rawSucursal && rawSucursal !== 'todas' && Number(rawSucursal) > 0
                ? Number(rawSucursal)
                : null;

            const storeActual = contextStorage.getStore() ?? storeInicial;
            const ejecutar = () => notificar({
                method: req.method,
                path: ruta,
                usuario,
                empresaId,
                sucursalId,
            });

            const promesa = Promise.resolve()
                .then(() => (storeActual ? contextStorage.run(storeActual, ejecutar) : ejecutar()))
                .catch((error) => {
                    console.error('[ActividadEmpleado Middleware Error]:', error?.message ?? error);
                });

            if (typeof workerCtx?.waitUntil === 'function') {
                workerCtx.waitUntil(promesa);
            } else if (typeof cfWaitUntil === 'function') {
                cfWaitUntil(promesa);
            }
        });

        next();
    };
}

export const actividadEmpleadoMiddleware = crearActividadEmpleadoMiddleware();
