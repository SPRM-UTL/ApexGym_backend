/**
 * Sistema: ApexGym Backend
 * Modificación: 01/10/2026 - Emmanuelle Hernández Oropeza
 * Descripción: Control operativo de caja: validaciones de saldo disponible en salidas,
 *              restricción de apertura única por caja, registro de desglose de billetes
 *              en arqueo y endpoint de validación de corte de caja.
 */
import express from 'express';
import { UsuarioController } from '../controller/UsuarioController.js';
import { SeccionController } from '../controller/SeccionController.js';
import { RolController } from '../controller/RolController.js';
import { TipoActividadController } from '../controller/TipoActividadController.js';
import { AreaTrabajoController } from '../controller/AreaTrabajoController.js';
import { ConfiguracionSistemaController } from '../controller/ConfiguracionSistemaController.js';
import { CajaController } from '../controller/CajaController.js';
import { PuestoController } from '../controller/PuestoController.js';
import { EstadoEmpleadoController } from '../controller/EstadoEmpleadoController.js';
import { EmpleadoController } from '../controller/EmpleadoController.js';
import { AperturaCajaController } from '../controller/AperturaCajaController.js';
import { MovimientoCajaController } from '../controller/MovimientoCajaController.js';
import { CorteCajaController } from '../controller/CorteCajaController.js';
import { autenticarUsuario, verificarEmpleado, verificarPermiso } from '../middleware/authMiddleware.js';
import { CategoriaProductoController } from '../controller/CategoriaProductoController.js';
import { ProductoController } from '../controller/ProductoController.js';
import { EstadoClienteController } from '../controller/EstadoClienteController.js';
import { ClienteController } from '../controller/ClienteController.js';
import { EstadoMembresiaController } from '../controller/EstadoMembresiaController.js';
import { TipoMembresiaController } from '../controller/TipoMembresiaController.js';
import { TipoVisitaController } from '../controller/TipoVisitaController.js';
import { ClienteMembresiaController } from '../controller/ClienteMembresiaController.js';
import { MetodoPagoController } from '../controller/MetodoPagoController.js';
import { ServicioController } from '../controller/ServicioController.js';
import { EmpresaController } from '../controller/EmpresaController.js';
import { uploadImagen } from '../middleware/uploadMiddleware.js';
import { VentaController } from '../controller/VentaController.js';
import { DevolucionController } from '../controller/DevolucionController.js';
import { SucursalController } from '../controller/SucursalController.js';
import { AsistenciaController } from '../controller/AsistenciaController.js';
import { VisitaController } from '../controller/VisitaController.js';


import { PagoController } from '../controller/PagoController.js';
import { PedidoCompraController } from '../controller/PedidoCompraController.js';
import { AlmacenController } from '../controller/AlmacenController.js';
import { ReporteController } from '../controller/ReporteController.js';
import { actividadEmpleadoMiddleware } from '../middleware/actividadEmpleadoMiddleware.js';
import { notificacionRoutes } from './notificacionRoutes.js';
import { dispositivoRoutes } from './dispositivoRoutes.js';

const router = express.Router();
router.use(actividadEmpleadoMiddleware);

const esClienteRequest = (req) => {
    return Boolean(
        req.usuario?.esCliente ||
        req.user?.esCliente ||
        req.usuario?.clienteId ||
        req.user?.clienteId ||
        req.usuario?.roles?.some((r) => r.nombre?.toLowerCase() === 'cliente') ||
        req.user?.roles?.some((r) => r.nombre?.toLowerCase() === 'cliente')
    );
};


const uploadImagenUsuario = uploadImagen('usuarios', {
    transformation: [{ width: 800, height: 800, crop: 'limit', quality: 'auto:good' }],
});
const uploadImagenEmpleado = uploadImagen('empleados');
const uploadImagenProducto = uploadImagen('productos');
const uploadImagenServicio = uploadImagen('servicios');
const uploadImagenMembresia = uploadImagen('mebresias');
const usuarioController = new UsuarioController();
const seccionController = new SeccionController();
const rolController = new RolController();
const tipoActividadController = new TipoActividadController();
const areaTrabajoController = new AreaTrabajoController();
const configuracionSistemaController = new ConfiguracionSistemaController();
const categoriaProductoController = new CategoriaProductoController();
const productoController = new ProductoController();
const estadoClienteController = new EstadoClienteController();
const clienteController = new ClienteController();
const estadoMembresiaController = new EstadoMembresiaController();
const tipoMembresiaController = new TipoMembresiaController();
const tipoVisitaController = new TipoVisitaController();
const clienteMembresiaController = new ClienteMembresiaController();
const metodoPagoController = new MetodoPagoController();
const ventaController = new VentaController();
const devolucionController = new DevolucionController();

const productoRoutes = express.Router();
const CategoriaProductoRoutes = express.Router();
const cajaController = new CajaController();
const puestoController = new PuestoController();
const estadoEmpleadoController = new EstadoEmpleadoController();
const empleadoController = new EmpleadoController();
const aperturaCajaController = new AperturaCajaController();
const movimientoCajaController = new MovimientoCajaController();
const corteCajaController = new CorteCajaController();

const estadoClienteRoutes = express.Router();
const clienteRoutes = express.Router();
const estadoMembresiaRoutes = express.Router();
const tipoMembresiaRoutes = express.Router();
const tipoVisitaRoutes = express.Router();
const clienteMembresiaRoutes = express.Router();
const usuarioRoutes = express.Router();
const seccionRoutes = express.Router();
const rolRoutes = express.Router();
const tipoActividadRoutes = express.Router();
const areaTrabajoRoutes = express.Router();
const configuracionSistemaRoutes = express.Router();
const cajaRoutes = express.Router();
const puestoRoutes = express.Router();
const estadoEmpleadoRoutes = express.Router();
const empleadoRoutes = express.Router();
const aperturaCajaRoutes = express.Router();
const movimientoCajaRoutes = express.Router();
const corteCajaRoutes = express.Router();
const metodoPagoRoutes = express.Router();
const ventaRoutes = express.Router();
const servicioController = new ServicioController();
const servicioRoutes = express.Router();
const empresaController = new EmpresaController();
const empresaRoutes = express.Router();
const sucursalController = new SucursalController();
const sucursalRoutes = express.Router();
const pagoController = new PagoController();
const pagoRoutes = express.Router();
const pedidoCompraController = new PedidoCompraController();
const pedidoCompraRoutes = express.Router();
const asistenciaController = new AsistenciaController();
const asistenciaRoutes = express.Router();
const visitaController = new VisitaController();
const visitaRoutes = express.Router();
const almacenController = new AlmacenController();
const almacenRoutes = express.Router();
const reporteController = new ReporteController();
const reporteRoutes = express.Router();

// ── Rutas públicas (sin autenticación) ──────────────────────────────────────
usuarioRoutes.post('/verificarCredenciales', usuarioController.verificarCredenciales.bind(usuarioController));
usuarioRoutes.post('/login-movil', usuarioController.loginMovil.bind(usuarioController));
usuarioRoutes.post('/login-mobile', usuarioController.loginMovil.bind(usuarioController));

// ── Rutas protegidas (autenticación + permiso específico) ───────────────────
usuarioRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Usuarios', 'Listar'),
    usuarioController.obtenerTodos.bind(usuarioController)
);

usuarioRoutes.post(
    '/registrarUsuario',
    autenticarUsuario,
    verificarPermiso('Usuarios', 'Crear'),
    uploadImagenUsuario,
    usuarioController.registrarUsuario.bind(usuarioController)
);

usuarioRoutes.put(
    '/actualizarUsuario',
    autenticarUsuario,
    verificarPermiso('Usuarios', 'Editar'),
    uploadImagenUsuario,
    usuarioController.actualizarUsuario.bind(usuarioController)
);

usuarioRoutes.delete(
    '/eliminarUsuario',
    autenticarUsuario,
    verificarPermiso('Usuarios', 'Eliminar'),
    usuarioController.eliminarUsuario.bind(usuarioController)
);

usuarioRoutes.post(
    '/logout',
    autenticarUsuario,
    usuarioController.logout.bind(usuarioController)
);
usuarioRoutes.post(
    '/logout-movil',
    autenticarUsuario,
    usuarioController.logout.bind(usuarioController)
);

// ── Rutas de secciones ───────────────────────────────────────────────────────
seccionRoutes.get(
    '/mis-secciones',
    autenticarUsuario,
    verificarEmpleado,
    seccionController.obtenerMisSecciones.bind(seccionController)
);

// ── Rutas de roles ───────────────────────────────────────────────────────────
rolRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Administración de roles', 'Listar'),
    rolController.obtenerTodos.bind(rolController)
);

rolRoutes.get(
    '/permisos',
    autenticarUsuario,
    verificarPermiso('Administración de roles', 'Listar'),
    rolController.obtenerPermisos.bind(rolController)
);

rolRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Administración de roles', 'Crear'),
    rolController.crear.bind(rolController)
);

rolRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Administración de roles', 'Editar'),
    rolController.actualizar.bind(rolController)
);

rolRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Administración de roles', 'Eliminar'),
    rolController.eliminar.bind(rolController)
);

// ── Rutas de tipos de actividad ──────────────────────────────────────────────
tipoActividadRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Tipos de Actividad', 'Listar'),
    tipoActividadController.obtenerTodos.bind(tipoActividadController)
);
tipoActividadRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Tipos de Actividad', 'Crear'),
    tipoActividadController.crear.bind(tipoActividadController)
);
tipoActividadRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Tipos de Actividad', 'Editar'),
    tipoActividadController.actualizar.bind(tipoActividadController)
);
tipoActividadRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Tipos de Actividad', 'Eliminar'),
    tipoActividadController.eliminar.bind(tipoActividadController)
);

// ── Rutas de áreas de trabajo ────────────────────────────────────────────────
areaTrabajoRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Áreas de Trabajo', 'Listar'),
    areaTrabajoController.obtenerTodos.bind(areaTrabajoController)
);
areaTrabajoRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Áreas de Trabajo', 'Listar'),
    areaTrabajoController.obtenerPorId.bind(areaTrabajoController)
);
areaTrabajoRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Áreas de Trabajo', 'Crear'),
    areaTrabajoController.crear.bind(areaTrabajoController)
);
areaTrabajoRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Áreas de Trabajo', 'Editar'),
    areaTrabajoController.actualizar.bind(areaTrabajoController)
);
areaTrabajoRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Áreas de Trabajo', 'Eliminar'),
    areaTrabajoController.eliminar.bind(areaTrabajoController)
);

// ── Rutas de configuración del sistema ──────────────────────────────────────
configuracionSistemaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Configuración del Sistema', 'Listar'),
    configuracionSistemaController.obtenerTodos.bind(configuracionSistemaController)
);
configuracionSistemaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Configuración del Sistema', 'Crear'),
    configuracionSistemaController.crear.bind(configuracionSistemaController)
);
configuracionSistemaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Configuración del Sistema', 'Editar'),
    configuracionSistemaController.actualizar.bind(configuracionSistemaController)
);
configuracionSistemaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Configuración del Sistema', 'Eliminar'),
    configuracionSistemaController.eliminar.bind(configuracionSistemaController)
);

// ── Rutas de Cajas ───────────────────────────────────────────────────────────
cajaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Cajas', 'Listar'),
    cajaController.obtenerTodos.bind(cajaController)
);
cajaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Cajas', 'Listar'),
    cajaController.obtenerPorId.bind(cajaController)
);
cajaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Cajas', 'Crear'),
    cajaController.crear.bind(cajaController)
);
cajaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Cajas', 'Editar'),
    cajaController.actualizar.bind(cajaController)
);
cajaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Cajas', 'Eliminar'),
    cajaController.eliminar.bind(cajaController)
);

// ── Rutas de Puestos ─────────────────────────────────────────────────────────
puestoRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Puestos', 'Listar'),
    puestoController.obtenerTodos.bind(puestoController)
);
puestoRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Puestos', 'Listar'),
    puestoController.obtenerPorId.bind(puestoController)
);
puestoRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Puestos', 'Crear'),
    puestoController.crear.bind(puestoController)
);
puestoRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Puestos', 'Editar'),
    puestoController.actualizar.bind(puestoController)
);
puestoRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Puestos', 'Eliminar'),
    puestoController.eliminar.bind(puestoController)
);

// ── Rutas de Estados de Empleado ─────────────────────────────────────────────
estadoEmpleadoRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Estados de Empleado', 'Listar'),
    estadoEmpleadoController.obtenerTodos.bind(estadoEmpleadoController)
);
estadoEmpleadoRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Estados de Empleado', 'Listar'),
    estadoEmpleadoController.obtenerPorId.bind(estadoEmpleadoController)
);
estadoEmpleadoRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Estados de Empleado', 'Crear'),
    estadoEmpleadoController.crear.bind(estadoEmpleadoController)
);
estadoEmpleadoRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Estados de Empleado', 'Editar'),
    estadoEmpleadoController.actualizar.bind(estadoEmpleadoController)
);
estadoEmpleadoRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Estados de Empleado', 'Eliminar'),
    estadoEmpleadoController.eliminar.bind(estadoEmpleadoController)
);

// ── Rutas de Empleados ───────────────────────────────────────────────────────
empleadoRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Empleados', 'Listar'),
    empleadoController.obtenerTodos.bind(empleadoController)
);
empleadoRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Empleados', 'Listar'),
    empleadoController.obtenerPorId.bind(empleadoController)
);
empleadoRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Empleados', 'Crear'),
    uploadImagenEmpleado,
    empleadoController.crear.bind(empleadoController)
);
empleadoRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Empleados', 'Editar'),
    uploadImagenEmpleado,
    empleadoController.actualizar.bind(empleadoController)
);
empleadoRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Empleados', 'Eliminar'),
    empleadoController.eliminar.bind(empleadoController)
);

// ── Rutas de Categorías de Productos ───────────────────────────────────────
CategoriaProductoRoutes.get(
    '/filtro-venta',
    autenticarUsuario,
    verificarPermiso('Categorías de Productos', 'Listar'),
    categoriaProductoController.obtenerParaVenta.bind(categoriaProductoController)
);
CategoriaProductoRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Categorías de Productos', 'Listar'),
    categoriaProductoController.obtenerTodos.bind(categoriaProductoController)
);

CategoriaProductoRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Categorías de Productos', 'Crear'),
    categoriaProductoController.crear.bind(categoriaProductoController)
);

CategoriaProductoRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Categorías de Productos', 'Editar'),
    categoriaProductoController.actualizar.bind(categoriaProductoController)
);

CategoriaProductoRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Categorías de Productos', 'Eliminar'),
    categoriaProductoController.eliminar.bind(categoriaProductoController)
);
//------Productos ------------------
productoRoutes.get(
    '/productosClientes/traer',
    autenticarUsuario,
    productoController.getProductosCliente.bind(productoController)
);
productoRoutes.get(
    '/venta/disponibles',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Listar')(req, res, next);
    },
    productoController.obtenerDisponiblesParaVenta.bind(productoController)
);
productoRoutes.get(
    '/catalogo',
    autenticarUsuario,
    verificarPermiso('Productos','Listar'),
    productoController.obtenerCatalogoPaginado.bind(productoController)
);
productoRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Productos','Listar'),
    productoController.obtenerTodos.bind(productoController)
);

productoRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Productos','Crear'),
    uploadImagenProducto,
    productoController.crear.bind(productoController)
);

productoRoutes.put(
    '/',
    autenticarUsuario,
    verificarPermiso('Productos','Editar'),
    uploadImagenProducto,
    productoController.actualizar.bind(productoController)
);

productoRoutes.delete(
    '/',
    autenticarUsuario,
    verificarPermiso('Productos','Eliminar'),
    productoController.eliminar.bind(productoController)
);

// ── Rutas de Apertura de Caja ────────────────────────────────────────────────
aperturaCajaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Apertura de Caja', 'Listar'),
    aperturaCajaController.obtenerTodos.bind(aperturaCajaController)
);
aperturaCajaRoutes.get(
    '/abierta',
    autenticarUsuario,
    verificarPermiso('Apertura de Caja', 'Listar'),
    aperturaCajaController.obtenerAbiertas.bind(aperturaCajaController)
);
aperturaCajaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Apertura de Caja', 'Listar'),
    aperturaCajaController.obtenerPorId.bind(aperturaCajaController)
);
aperturaCajaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Apertura de Caja', 'Crear'),
    aperturaCajaController.crear.bind(aperturaCajaController)
);
aperturaCajaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Apertura de Caja', 'Editar'),
    aperturaCajaController.actualizar.bind(aperturaCajaController)
);
aperturaCajaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Apertura de Caja', 'Eliminar'),
    aperturaCajaController.eliminar.bind(aperturaCajaController)
);
aperturaCajaRoutes.post(
    '/:id/cerrar',
    autenticarUsuario,
    verificarPermiso('Apertura de Caja', 'Editar'),
    aperturaCajaController.cerrar.bind(aperturaCajaController)
);

// ── Rutas de Movimientos de Caja ─────────────────────────────────────────────
movimientoCajaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Listar'),
    movimientoCajaController.obtenerTodos.bind(movimientoCajaController)
);
movimientoCajaRoutes.get(
    '/apertura/:aperturaCajaId',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Listar'),
    movimientoCajaController.obtenerPorApertura.bind(movimientoCajaController)
);
movimientoCajaRoutes.get(
    '/apertura/:aperturaCajaId/resumen',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Listar'),
    movimientoCajaController.obtenerResumenApertura.bind(movimientoCajaController)
);
movimientoCajaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Listar'),
    movimientoCajaController.obtenerPorId.bind(movimientoCajaController)
);
movimientoCajaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Crear'),
    movimientoCajaController.crear.bind(movimientoCajaController)
);
movimientoCajaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Editar'),
    movimientoCajaController.actualizar.bind(movimientoCajaController)
);
movimientoCajaRoutes.put(
    '/:id/validar',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Editar'),
    movimientoCajaController.validar.bind(movimientoCajaController)
);
movimientoCajaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Movimientos de Caja', 'Eliminar'),
    movimientoCajaController.eliminar.bind(movimientoCajaController)
);

// ── Rutas de Corte de Caja ───────────────────────────────────────────────────
corteCajaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Corte de Caja', 'Listar'),
    corteCajaController.obtenerTodos.bind(corteCajaController)
);
corteCajaRoutes.get(
    '/apertura/:aperturaCajaId',
    autenticarUsuario,
    verificarPermiso('Corte de Caja', 'Listar'),
    corteCajaController.obtenerPorApertura.bind(corteCajaController)
);
corteCajaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Corte de Caja', 'Listar'),
    corteCajaController.obtenerPorId.bind(corteCajaController)
);
corteCajaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Corte de Caja', 'Crear'),
    corteCajaController.crear.bind(corteCajaController)
);
corteCajaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Corte de Caja', 'Editar'),
    corteCajaController.actualizar.bind(corteCajaController)
);
corteCajaRoutes.put(
    '/:id/validar',
    autenticarUsuario,
    verificarPermiso('Corte de Caja', 'Editar'),
    corteCajaController.validar.bind(corteCajaController)
);
corteCajaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Corte de Caja', 'Eliminar'),
    corteCajaController.eliminar.bind(corteCajaController)
);


// ── Rutas de Estados de Cliente ──────────────────────────────────────────────
estadoClienteRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Estados de Cliente', 'Listar'),
    estadoClienteController.obtenerTodos.bind(estadoClienteController)
);

estadoClienteRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Estados de Cliente', 'Crear'),
    estadoClienteController.crear.bind(estadoClienteController)
);

estadoClienteRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Estados de Cliente', 'Editar'),
    estadoClienteController.actualizar.bind(estadoClienteController)
);

estadoClienteRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Estados de Cliente', 'Eliminar'),
    estadoClienteController.eliminar.bind(estadoClienteController)
);

// ── Rutas de Clientes ────────────────────────────────────────────────────────
clienteRoutes.post(
    '/verificarCredenciales',
    clienteController.verificarCredenciales.bind(clienteController)
);
clienteRoutes.post(
    '/verificarCorreo',
    clienteController.verificarCorreo.bind(clienteController)
);
clienteRoutes.post(
    '/registrar',
    clienteController.registrar.bind(clienteController)
);
clienteRoutes.get(
    '/buscar',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Listar'),
    clienteController.buscarPorNombreOId.bind(clienteController)
);
clienteRoutes.get(
    '/mi-perfil',
    autenticarUsuario,
    clienteController.obtenerMiPerfil.bind(clienteController)
);
clienteRoutes.put(
    '/mi-perfil',
    autenticarUsuario,
    clienteController.actualizarMiPerfil.bind(clienteController)
);
clienteRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Listar'),
    clienteController.obtenerTodos.bind(clienteController)
);
clienteRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Crear'),
    clienteController.crear.bind(clienteController)
);
clienteRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Editar'),
    clienteController.actualizar.bind(clienteController)
);
clienteRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Eliminar'),
    clienteController.eliminar.bind(clienteController)
);

// ── Rutas de Estados de Membresía ────────────────────────────────────────────
estadoMembresiaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Estados de Membresía', 'Listar'),
    estadoMembresiaController.obtenerTodos.bind(estadoMembresiaController)
);
estadoMembresiaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Estados de Membresía', 'Crear'),
    estadoMembresiaController.crear.bind(estadoMembresiaController)
);
estadoMembresiaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Estados de Membresía', 'Editar'),
    estadoMembresiaController.actualizar.bind(estadoMembresiaController)
);
estadoMembresiaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Estados de Membresía', 'Eliminar'),
    estadoMembresiaController.eliminar.bind(estadoMembresiaController)
);

// ── Rutas de Tipos de Membresía ──────────────────────────────────────────────
tipoMembresiaRoutes.get(
    '/venta/disponibles',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Listar')(req, res, next);
    },
    tipoMembresiaController.getTiposMembresiaCliente.bind(tipoMembresiaController)
);
tipoMembresiaRoutes.get(
    '/catalogo',
    autenticarUsuario,
    verificarPermiso('Tipos de Membresía', 'Listar'),
    tipoMembresiaController.obtenerCatalogoPaginado.bind(tipoMembresiaController)
);
tipoMembresiaRoutes.get(
    '/membresiasCliente',
    tipoMembresiaController.getTiposMembresiaCliente.bind(tipoMembresiaController)
);
tipoMembresiaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Tipos de Membresía', 'Listar'),
    tipoMembresiaController.obtenerTodos.bind(tipoMembresiaController)
);
tipoMembresiaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Tipos de Membresía', 'Crear'),
    uploadImagenMembresia,
    tipoMembresiaController.crear.bind(tipoMembresiaController)
);
tipoMembresiaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Tipos de Membresía', 'Editar'),
    uploadImagenMembresia,
    tipoMembresiaController.actualizar.bind(tipoMembresiaController)
);
tipoMembresiaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Tipos de Membresía', 'Eliminar'),
    tipoMembresiaController.eliminar.bind(tipoMembresiaController)
);

// ── Rutas de Tipos de Visita ─────────────────────────────────────────────────
tipoVisitaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Tipos de Visita', 'Listar'),
    tipoVisitaController.obtenerTodos.bind(tipoVisitaController)
);
tipoVisitaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Tipos de Visita', 'Crear'),
    tipoVisitaController.crear.bind(tipoVisitaController)
);
tipoVisitaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Tipos de Visita', 'Editar'),
    tipoVisitaController.actualizar.bind(tipoVisitaController)
);
tipoVisitaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Tipos de Visita', 'Eliminar'),
    tipoVisitaController.eliminar.bind(tipoVisitaController)
);

// ── Rutas de Clientes Membresías ─────────────────────────────────────────────
clienteMembresiaRoutes.get(
    '/mi-membresia',
    autenticarUsuario,
    clienteMembresiaController.obtenerMiMembresia.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Listar'),
    clienteMembresiaController.obtenerTodos.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.get(
    '/cliente/:clienteId',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Listar'),
    clienteMembresiaController.obtenerHistorialPorCliente.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.get(
    '/cliente/:clienteId/activa',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Listar'),
    clienteMembresiaController.obtenerActivaPorCliente.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Listar'),
    clienteMembresiaController.obtenerPorId.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Crear'),
    clienteMembresiaController.asignar.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.put(
    '/:id/renovar',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Editar'),
    clienteMembresiaController.renovar.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.post(
    '/:id/renovar',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Crear'),
    clienteMembresiaController.renovar.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.put(
    '/:id/cancelar',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Editar'),
    clienteMembresiaController.cancelar.bind(clienteMembresiaController)
);
clienteMembresiaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Clientes', 'Eliminar'),
    clienteMembresiaController.eliminar.bind(clienteMembresiaController)
);
//---Rutas Métodos de Pago-------------------------



metodoPagoRoutes.get(
    '/activos',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Métodos de Pago', 'Listar')(req, res, next);
    },
    metodoPagoController.obtenerActivos.bind(metodoPagoController)
);
metodoPagoRoutes.get(
    '/',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Métodos de Pago', 'Listar')(req, res, next);
    },
    metodoPagoController.obtenerTodos.bind(metodoPagoController)
);

metodoPagoRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Métodos de Pago', 'Crear'),
    metodoPagoController.crear.bind(metodoPagoController)
);

metodoPagoRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Métodos de Pago', 'Editar'),
    metodoPagoController.actualizar.bind(metodoPagoController)
);

metodoPagoRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Métodos de Pago', 'Eliminar'),
    metodoPagoController.eliminar.bind(metodoPagoController)
);


ventaRoutes.get(
    '/',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Listar')(req, res, next);
    },
    ventaController.obtenerTodos.bind(ventaController)
)

ventaRoutes.get(
    '/resumen',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Listar'),
    ventaController.obtenerResumen.bind(ventaController)
)

ventaRoutes.get(
    '/:id/pago',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Listar')(req, res, next);
    },
    ventaController.consultarEstadoPago.bind(ventaController)
)

ventaRoutes.post(
    '/sincronizar-offline',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Crear'),
    ventaController.sincronizarOffline.bind(ventaController)
);

ventaRoutes.post(
    '/validar-entrega-qr',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Listar'),
    ventaController.validarEntregaQr.bind(ventaController)
);

ventaRoutes.patch(
    '/:id/entregar',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Editar'),
    ventaController.confirmarEntrega.bind(ventaController)
);

ventaRoutes.post(
    '/:id/pago/checkout',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Crear')(req, res, next);
    },
    ventaController.crearCheckoutPago.bind(ventaController)
)

ventaRoutes.get(
    '/:id',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Listar')(req, res, next);
    },
    ventaController.obtenerPorId.bind(ventaController)
)

ventaRoutes.get(
    '/:id/devoluciones/disponibilidad',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Listar'),
    devolucionController.obtenerDisponibilidad.bind(devolucionController)
)

ventaRoutes.post(
    '/:id/devoluciones/previsualizar',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Crear'),
    devolucionController.previsualizar.bind(devolucionController)
)

ventaRoutes.post(
    '/:id/devoluciones',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Crear'),
    devolucionController.crear.bind(devolucionController)
)

ventaRoutes.post(
    '/',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Crear')(req, res, next);
    },
    ventaController.create.bind(ventaController)
)

ventaRoutes.post(
    '/:id/cancelar',
    autenticarUsuario,
    verificarPermiso('Ventas', 'Eliminar'),
    ventaController.cancel.bind(ventaController)
)

//---Rutas Servicios-------------------------
servicioRoutes.get(
    '/venta/disponibles',
    autenticarUsuario,
    (req, res, next) => {
        if (esClienteRequest(req)) return next();
        return verificarPermiso('Ventas', 'Listar')(req, res, next);
    },
    servicioController.obtenerDisponiblesParaVenta.bind(servicioController)
);
servicioRoutes.get(
    '/catalogo',
    autenticarUsuario,
    verificarPermiso('Servicios', 'Listar'),
    servicioController.obtenerCatalogoPaginado.bind(servicioController)
);
servicioRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Servicios', 'Listar'),
    servicioController.obtenerTodos.bind(servicioController)
);

servicioRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Servicios', 'Listar'),
    servicioController.obtenerPorId.bind(servicioController)
);

servicioRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Servicios', 'Crear'),
    uploadImagenServicio,
    servicioController.crear.bind(servicioController)
);

servicioRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Servicios', 'Editar'),
    uploadImagenServicio,
    servicioController.actualizar.bind(servicioController)
);

servicioRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Servicios', 'Eliminar'),
    servicioController.eliminar.bind(servicioController)
);

servicioRoutes.get(
    '/serviciosClientes/traer',
    servicioController.getServiciosCliente.bind(servicioController)
);

// ── Rutas de Empresa ─────────────────────────────────────────────────────────
empresaRoutes.get(
    '/info-ticket',
    autenticarUsuario,
    empresaController.obtenerInfoTicket.bind(empresaController)
);

empresaRoutes.get(
    '/actual',
    autenticarUsuario,
    verificarPermiso('Empresa', 'Listar'),
    empresaController.obtenerActual.bind(empresaController)
);

empresaRoutes.put(
    '/actual',
    autenticarUsuario,
    verificarPermiso('Empresa', 'Editar'),
    empresaController.actualizarActual.bind(empresaController)
);

empresaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Empresa', 'Listar'),
    empresaController.obtenerTodos.bind(empresaController)
);

empresaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Empresa', 'Listar'),
    empresaController.obtenerPorId.bind(empresaController)
);

empresaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Empresa', 'Editar'),
    empresaController.actualizarActual.bind(empresaController)
);

router.use('/empresa', empresaRoutes);
router.use('/empresas', empresaRoutes);

// ── Rutas de Sucursales ──────────────────────────────────────────────────────
sucursalRoutes.get(
    '/actual',
    autenticarUsuario,
    sucursalController.obtenerActual.bind(sucursalController)
);

sucursalRoutes.get(
    '/disponibles',
    autenticarUsuario,
    verificarPermiso('Sucursales', 'Cambiar sucursal'),
    sucursalController.obtenerDisponibles.bind(sucursalController)
);

sucursalRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Sucursales', 'Listar'),
    sucursalController.obtenerTodos.bind(sucursalController)
);

sucursalRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Sucursales', 'Listar'),
    sucursalController.obtenerPorId.bind(sucursalController)
);

sucursalRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Sucursales', 'Crear'),
    sucursalController.crear.bind(sucursalController)
);

sucursalRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Sucursales', 'Editar'),
    sucursalController.actualizar.bind(sucursalController)
);

sucursalRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Sucursales', 'Eliminar'),
    sucursalController.eliminar.bind(sucursalController)
);

router.use('/sucursal', sucursalRoutes);
router.use('/sucursales', sucursalRoutes);

// ── Rutas de Asistencias ────────────────────────────────────────────────────
asistenciaRoutes.get(
    '/mi-qr',
    autenticarUsuario,
    asistenciaController.obtenerMiQr.bind(asistenciaController)
);

asistenciaRoutes.post(
    '/mi-qr/regenerar',
    autenticarUsuario,
    asistenciaController.regenerarMiQr.bind(asistenciaController)
);

asistenciaRoutes.post(
    '/validar-qr',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    asistenciaController.validarQr.bind(asistenciaController)
);

asistenciaRoutes.post(
    '/escanear-acceso',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Crear'),
    asistenciaController.escanearAcceso.bind(asistenciaController)
);

asistenciaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    asistenciaController.obtenerTodos.bind(asistenciaController)
);

asistenciaRoutes.get(
    '/buscar-cliente',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    asistenciaController.buscarCliente.bind(asistenciaController)
);

asistenciaRoutes.get(
    '/hoy',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    asistenciaController.obtenerHoy.bind(asistenciaController)
);

asistenciaRoutes.get(
    '/cliente/:clienteId',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    asistenciaController.historialPorCliente.bind(asistenciaController)
);

asistenciaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    asistenciaController.obtenerPorId.bind(asistenciaController)
);

asistenciaRoutes.post(
    '/validar-y-registrar',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Crear'),
    asistenciaController.validarYRegistrar.bind(asistenciaController)
);

asistenciaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Eliminar'),
    asistenciaController.eliminar.bind(asistenciaController)
);

// ── Rutas de Visitas ────────────────────────────────────────────────────────
visitaRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    visitaController.obtenerTodos.bind(visitaController)
);

visitaRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Crear'),
    visitaController.crear.bind(visitaController)
);

visitaRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Listar'),
    visitaController.obtenerPorId.bind(visitaController)
);

visitaRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Editar'),
    visitaController.actualizar.bind(visitaController)
);

visitaRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Accesos y Visitas', 'Eliminar'),
    visitaController.eliminar.bind(visitaController)
);
router.use('/productos', productoRoutes);
router.use('/categorias-productos', CategoriaProductoRoutes);
router.use('/estados-cliente', estadoClienteRoutes);
router.use('/clientes', clienteRoutes);
router.use('/clientes-membresias', clienteMembresiaRoutes);
router.use('/estados-membresia', estadoMembresiaRoutes);
router.use('/tipos-membresia', tipoMembresiaRoutes);
router.use('/tipos-visita', tipoVisitaRoutes);
router.use('/usuarios', usuarioRoutes);
router.use('/secciones', seccionRoutes);
router.use('/roles', rolRoutes);
router.use('/tipos-actividad', tipoActividadRoutes);
router.use('/areas-trabajo', areaTrabajoRoutes);
router.use('/configuraciones-sistema', configuracionSistemaRoutes);
router.use('/cajas', cajaRoutes);
router.use('/puestos', puestoRoutes);
router.use('/estados-empleado', estadoEmpleadoRoutes);
router.use('/categorias-productos', CategoriaProductoRoutes);
router.use('/aperturas-caja', aperturaCajaRoutes);
router.use('/movimientos-caja', movimientoCajaRoutes);
router.use('/cortes-caja', corteCajaRoutes);
router.use('/empleados', empleadoRoutes);
router.use('/metodos-pago',metodoPagoRoutes);
router.use('/ventas', ventaRoutes)
router.use('/metodos-pago', metodoPagoRoutes);
router.use('/servicios', servicioRoutes);
router.use('/asistencias', asistenciaRoutes);
router.use('/visitas', visitaRoutes);
router.use('/notificaciones', notificacionRoutes);
router.use('/dispositivos', dispositivoRoutes);

// ─── Pedidos de compra (Android -> validación web -> suma a inventario) ───────
pedidoCompraRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Pedidos de Compra', 'Listar'),
    pedidoCompraController.obtenerTodos.bind(pedidoCompraController)
);
pedidoCompraRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Pedidos de Compra', 'Listar'),
    pedidoCompraController.obtenerPorId.bind(pedidoCompraController)
);
pedidoCompraRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Pedidos de Compra', 'Crear'),
    pedidoCompraController.crear.bind(pedidoCompraController)
);
pedidoCompraRoutes.post(
    '/:id/aprobar',
    autenticarUsuario,
    verificarPermiso('Pedidos de Compra', 'Editar'),
    pedidoCompraController.aprobar.bind(pedidoCompraController)
);
pedidoCompraRoutes.post(
    '/:id/rechazar',
    autenticarUsuario,
    verificarPermiso('Pedidos de Compra', 'Editar'),
    pedidoCompraController.rechazar.bind(pedidoCompraController)
);

router.use('/pedidos-compra', pedidoCompraRoutes);

// ─── Multialmacenes por sucursal ────────────────────────────────────────────
almacenRoutes.get(
    '/',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Listar'),
    almacenController.obtenerTodos.bind(almacenController)
);
almacenRoutes.post(
    '/transferir',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Editar'),
    almacenController.transferirStock.bind(almacenController)
);
almacenRoutes.post(
    '/',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Crear'),
    almacenController.crear.bind(almacenController)
);
almacenRoutes.get(
    '/:id/inventario',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Listar'),
    almacenController.obtenerInventario.bind(almacenController)
);
almacenRoutes.put(
    '/:id/inventario/:productoId',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Editar'),
    almacenController.ajustarStock.bind(almacenController)
);
almacenRoutes.get(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Listar'),
    almacenController.obtenerPorId.bind(almacenController)
);
almacenRoutes.put(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Editar'),
    almacenController.actualizar.bind(almacenController)
);
almacenRoutes.delete(
    '/:id',
    autenticarUsuario,
    verificarPermiso('Almacenes', 'Eliminar'),
    almacenController.eliminar.bind(almacenController)
);

router.use('/almacenes', almacenRoutes);

// ─── Dashboard y Reportes ───────────────────────────────────────────────────
reporteRoutes.get(
    '/resumen',
    autenticarUsuario,
    verificarPermiso('Dashboard y Reportes', 'Listar'),
    reporteController.obtenerResumen.bind(reporteController)
);
reporteRoutes.get(
    '/ventas',
    autenticarUsuario,
    verificarPermiso('Dashboard y Reportes', 'Listar'),
    reporteController.obtenerVentas.bind(reporteController)
);
reporteRoutes.get(
    '/rendimiento',
    autenticarUsuario,
    verificarPermiso('Dashboard y Reportes', 'Listar'),
    reporteController.obtenerRendimiento.bind(reporteController)
);
reporteRoutes.get(
    '/top-productos',
    autenticarUsuario,
    verificarPermiso('Dashboard y Reportes', 'Listar'),
    reporteController.obtenerTopProductos.bind(reporteController)
);

router.use('/reportes', reporteRoutes);

// ─── Webhook de Mercado Pago para el flujo de ventas ────────────────────────
pagoRoutes.post('/webhook', pagoController.recibirWebhook.bind(pagoController));
router.use('/pagos', pagoRoutes);

export { router as api };
