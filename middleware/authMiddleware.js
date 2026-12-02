import { prisma } from "../dao/BaseDao.js";
import { tokenDao } from "../dao/TokenDao.js";
import { permisoDao } from "../dao/PermisoDao.js";
import { ResponseModel } from "../modelos/ResponseModel.js";
import { contextStorage } from "./contextoMiddleware.js";
import { obtenerOpcionesCookie } from "../utils/utilesSeguridad.js";

// ── Autenticación ────────────────────────────────────────────────────────────
/**
 * Verifica que el request tenga un token válido (vía cookie o header Authorization: Bearer).
 * Inyecta req.usuario y req.user con empresaId (fallback a 1) para uso posterior.
 */
export const autenticarUsuario = async (req, res, next) => {

    try {

        let token = req.cookies?.token;

        if (!token && req.headers.authorization) {
            const partes = req.headers.authorization.split(" ");
            if (partes.length === 2 && partes[0] === "Bearer") {
                token = partes[1];
            }
        }

        if (!token || typeof token !== "string" || token === "undefined" || token === "null" || token.trim() === "") {
            const response = new ResponseModel(null, 1, "Formato de token inválido", 401);
            return res.status(401).json(response);
        }

        const resultado = await tokenDao.validarTokenSesion(token);

        if (!resultado.valido) {

            let mensaje = "Token inválido";

            switch (resultado.motivo) {
                case "TOKEN_REVOCADO":
                    mensaje = "Token revocado";
                    break;
                case "TOKEN_EXPIRADO":
                    mensaje = "Token expirado";
                    break;
                case "TOKEN_INVALIDO":
                    mensaje = "Token inválido";
                    break;
            }
            
            //limpiamos en caso de algun error
            res.clearCookie('token', obtenerOpcionesCookie(req))
            
            const response = new ResponseModel(null, 1, mensaje, 401);
            return res.status(401).json(response);
        }

        const usuarioId = resultado.token.usuario?.id;
        const empresaId = resultado.token.usuario?.empresaId ?? 1;

        const contextoActual = contextStorage.getStore() || { empresaId, sucursalId: 1 };
        let sucursalEfectiva = 'sucursalId' in contextoActual ? contextoActual.sucursalId : 1;

        let roles = [];
        let clienteId = null;
        let esCliente = false;
        let empleadoId = null;
        let puedeCambiarSucursal = false;

        if (usuarioId) {
            const [rolesUsuario, cliente, empleado] = await Promise.all([
                prisma.usuarioRol.findMany({
                    where: { usuarioId, deletedAt: null },
                    include: { rol: true }
                }),
                prisma.cliente.findFirst({
                    where: { usuarioId, deletedAt: null },
                    select: { id: true }
                }),
                prisma.empleado.findFirst({
                    where: { usuarioId, deletedAt: null },
                    select: { id: true, sucursalId: true },
                }),
            ]);

            roles = rolesUsuario.map((ur) => ur.rol).filter(Boolean);
            const tieneRolCliente = roles.some((r) => r.nombre === 'Cliente' && !r.deletedAt);
            permisoDao.registrarEsClienteEnRequest(usuarioId, tieneRolCliente);

            clienteId = cliente?.id ?? null;
            esCliente = Boolean(clienteId || roles.some((r) => r.nombre?.toLowerCase() === 'cliente'));

            if (!tieneRolCliente) {
                puedeCambiarSucursal = await permisoDao.tienePermiso(usuarioId, 'Sucursales', 'Cambiar sucursal', 'GET');
            }

            if (empleado) {
                empleadoId = empleado.id;
                if (!puedeCambiarSucursal && empleado.sucursalId) {
                    sucursalEfectiva = empleado.sucursalId;
                }
            }
        }

        const usuarioAutenticado = {
            ...resultado.token.usuario,
            empresaId,
            sucursalId: sucursalEfectiva,
            puedeCambiarSucursal,
            roles,
            clienteId,
            esCliente,
            empleadoId,
            esEmpleado: Boolean(empleadoId),
        };

        req.token = token;
        req.usuario = usuarioAutenticado;
        req.user = usuarioAutenticado;

        if (sucursalEfectiva !== contextoActual.sucursalId || empresaId !== contextoActual.empresaId) {
            return contextStorage.run({ ...contextoActual, empresaId, sucursalId: sucursalEfectiva }, () => {
                next();
            });
        }

        next();

    } catch (error) {

        console.error("Error en autenticación:", error);
        const response = new ResponseModel(null, 1, error.message || "Error al validar el token", 500);
        return res.status(500).json(response);
    }
};

// ── Autorización ─────────────────────────────────────────────────────────────
/**
 * Factory que devuelve un middleware que verifica si el usuario autenticado
 * tiene el permiso requerido (módulo + acción + método HTTP).
 *
 * Debe usarse DESPUÉS de autenticarUsuario.
 *
 * @param {string} modulo  - Nombre del módulo en BD, ej: "Usuarios"
 * @param {string} accion  - Nombre de la acción en BD, ej: "Listar"
 *
 * El método HTTP se toma automáticamente de req.method.
 */
export const verificarPermiso = (modulo, accion, metodoForzado = null) => async (req, res, next) => {

    try {

        const usuarioId = req.usuario?.id ?? req.user?.id;

        if (!usuarioId) {
            const response = new ResponseModel(null, 1, "Usuario no autenticado", 401);
            return res.status(401).json(response);
        }

        const metodo = (metodoForzado ?? req.method).toUpperCase();
        let tiene = await permisoDao.tienePermiso(usuarioId, modulo, accion, metodo);

        if (!tiene && !metodoForzado) {
            const metodoPorDefecto = accion === 'Listar' ? 'GET' : (accion === 'Eliminar' ? 'DELETE' : (accion === 'Editar' ? 'PUT' : 'POST'));
            tiene = await permisoDao.tienePermiso(usuarioId, modulo, accion, metodoPorDefecto);
        }

        if (!tiene) {
            const response = new ResponseModel(
                null,
                1,
                `No tienes permiso para realizar esta acción (${accion} ${modulo})`,
                403
            );
            return res.status(403).json(response);
        }

        next();

    } catch (error) {

        console.error("Error al verificar permiso:", error);
        const response = new ResponseModel(null, 1, error.message || "Error al verificar permisos", 500);
        return res.status(500).json(response);
    }
};

/** Restringe rutas autenticadas que no usan permisos granulares a cuentas de empleado. */
export const verificarEmpleado = async (req, res, next) => {
    try {
        const usuarioId = req.usuario?.id ?? req.user?.id;
        if (!usuarioId) {
            const response = new ResponseModel(null, 1, "Usuario no autenticado", 401);
            return res.status(401).json(response);
        }

        if (await permisoDao.esCliente(usuarioId)) {
            const response = new ResponseModel(null, 1, "Acceso reservado para empleados", 403);
            return res.status(403).json(response);
        }

        return next();
    } catch (error) {
        console.error("Error al verificar el rol del usuario:", error);
        const response = new ResponseModel(null, 1, error.message || "Error al verificar el rol", 500);
        return res.status(500).json(response);
    }
};
