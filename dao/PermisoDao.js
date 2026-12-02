import { BaseDao, prisma } from "./BaseDao.js";
import { contextStorage } from "../middleware/contextoMiddleware.js";

export class PermisoDao extends BaseDao {
    constructor() {
        super("permiso", { useEmpresa: false });
    }

    obtenerCacheRequest() {
        const store = contextStorage.getStore();
        if (!store) return null;
        if (!store._permisoCache) {
            store._permisoCache = {
                permisos: new Map(),
                esCliente: new Map(),
            };
        }
        return store._permisoCache;
    }

    registrarEsClienteEnRequest(usuarioId, valor) {
        const cache = this.obtenerCacheRequest();
        if (cache) {
            cache.esCliente.set(Number(usuarioId), Boolean(valor));
        }
    }

    /**
     * Obtiene todos los permisos efectivos de un usuario en una sola consulta SQL
     * (roles activos + permisos directos) con caché por request.
     * Retorna un Set con claves "MODULO|ACCION|METODO" para búsqueda O(1).
     */
    async obtenerPermisosEfectivos(usuarioId) {
        const id = Number(usuarioId);
        const cache = this.obtenerCacheRequest();
        if (cache?.permisos.has(id)) {
            return cache.permisos.get(id);
        }

        const filas = await prisma.$queryRaw`
            SELECT DISTINCT
                m.nombre AS moduloNombre,
                a.nombre AS accionNombre,
                p.metodo AS metodo
            FROM permisos p
            INNER JOIN modulos m ON m.id = p.modulo_id
            INNER JOIN acciones a ON a.id = p.accion_id
            WHERE p.deleted_at IS NULL
              AND (
                  EXISTS (
                      SELECT 1
                      FROM roles_permisos rp
                      INNER JOIN usuarios_roles ur ON ur.rol_id = rp.rol_id
                      WHERE rp.permiso_id = p.id
                        AND rp.deleted_at IS NULL
                        AND ur.usuario_id = ${id}
                        AND ur.deleted_at IS NULL
                  )
                  OR EXISTS (
                      SELECT 1
                      FROM usuarios_permisos up
                      WHERE up.permiso_id = p.id
                        AND up.usuario_id = ${id}
                        AND up.deleted_at IS NULL
                  )
              )
        `;

        const claves = new Set();
        for (const fila of filas) {
            if (!fila?.moduloNombre || !fila?.accionNombre || !fila?.metodo) continue;
            claves.add(`${fila.moduloNombre}|${fila.accionNombre}|${fila.metodo}`);
            claves.add(`${String(fila.moduloNombre).toLowerCase()}|${String(fila.accionNombre).toLowerCase()}|${String(fila.metodo).toUpperCase()}`);
        }

        if (cache) {
            cache.permisos.set(id, claves);
        }

        return claves;
    }

    /**
     * Verifica si un usuario tiene un permiso específico.
     * @param {number} usuarioId
     * @param {string} modulo  - Ej: "Usuarios" o "Empresa"
     * @param {string} accion  - Ej: "Listar"
     * @param {string} metodo  - Ej: "GET"
     */
    async tienePermiso(usuarioId, modulo, accion, metodo) {
        if (await this.esCliente(usuarioId)) {
            return false;
        }

        const claves = await this.obtenerPermisosEfectivos(usuarioId);
        return (
            claves.has(`${modulo}|${accion}|${metodo}`) ||
            claves.has(`${String(modulo).toLowerCase()}|${String(accion).toLowerCase()}|${String(metodo).toUpperCase()}`)
        );
    }

    async esCliente(usuarioId) {
        const id = Number(usuarioId);
        const cache = this.obtenerCacheRequest();
        if (cache?.esCliente.has(id)) {
            return cache.esCliente.get(id);
        }

        const asignacion = await prisma.usuarioRol.findFirst({
            where: {
                usuarioId: id,
                deletedAt: null,
                rol: {
                    nombre: 'Cliente',
                    deletedAt: null,
                },
            },
            select: { usuarioId: true },
        });
        const resultado = Boolean(asignacion);
        if (cache) {
            cache.esCliente.set(id, resultado);
        }
        return resultado;
    }
}

export const permisoDao = new PermisoDao();
