import { AsyncLocalStorage } from 'node:async_hooks';
import { crearPrismaParaRequest, esEntornoCloudflareWorkers } from '../dao/BaseDao.js';

export const contextStorage = new AsyncLocalStorage();

/**
 * Middleware para capturar y propagar de forma transparente el contexto de
 * empresaId y sucursalId (y el PrismaClient por request en Cloudflare Workers)
 * a través de toda la pila de ejecución asíncrona.
 */
export function contextoMiddleware(req, res, next) {
    const rawEmpresa =
        req.headers['x-empresa-id'] ??
        req.query?.empresaId ??
        req.user?.empresaId ??
        req.usuario?.empresaId ??
        1;
    const empresaId = Number(rawEmpresa) > 0 ? Number(rawEmpresa) : 1;

    const rawSucursal =
        req.headers['x-sucursal-id'] ??
        req.query?.sucursalId ??
        req.user?.sucursalId ??
        req.usuario?.sucursalId;

    let sucursalId = 1;
    if (rawSucursal === 'todas') {
        sucursalId = null; // null = ver todas las sucursales si tiene permiso
    } else if (rawSucursal !== undefined && rawSucursal !== null && rawSucursal !== '') {
        const parsed = Number(rawSucursal);
        sucursalId = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
    }

    const contextoBase = { empresaId, sucursalId };

    if (!esEntornoCloudflareWorkers()) {
        return contextStorage.run(contextoBase, () => {
            next();
        });
    }

    crearPrismaParaRequest()
        .then((requestPrisma) => {
            let desconectado = false;
            const liberarPrisma = () => {
                if (desconectado) return;
                desconectado = true;
                requestPrisma.$disconnect().catch((error) => {
                    console.error('Error al desconectar Prisma del request:', error);
                });
            };

            res.once('finish', liberarPrisma);
            res.once('close', liberarPrisma);

            contextStorage.run({ ...contextoBase, prisma: requestPrisma }, () => {
                next();
            });
        })
        .catch(next);
}
