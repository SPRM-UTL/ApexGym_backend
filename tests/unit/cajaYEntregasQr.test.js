import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../../dao/BaseDao.js';
import { firmarPayloadQrTicket, verificarPayloadQrTicket } from '../../utils/ticketQr.js';
import { VentaDao, calcularExpiracionReservaMismoDia } from '../../dao/VentaDao.js';
import { obtenerTotalesMovimientos } from '../../utils/calcularEfectivoCaja.js';
import { AsistenciaController } from '../../controller/AsistenciaController.js';

after(() => pool.end());

test('verificarPayloadQrTicket retorna valido: true para QR firmado y folio numérico', () => {
    const firmado = firmarPayloadQrTicket(33, 33);
    const resFirmado = verificarPayloadQrTicket(firmado);
    assert.equal(resFirmado.valido, true);
    assert.equal(resFirmado.ventaId, 33);
    assert.equal(resFirmado.folioId, 33);
    assert.equal(resFirmado.esQrFirmado, true);

    const resFolio = verificarPayloadQrTicket('#APX-00033');
    assert.equal(resFolio.valido, true);
    assert.equal(resFolio.ventaId, null);
    assert.equal(resFolio.folioId, 33);
    assert.equal(resFolio.esQrFirmado, false);

    assert.throws(
        () => verificarPayloadQrTicket('APEXGYM-TICKET|33|33|0000000000000000'),
        /inválido/i
    );
});

test('VentaDao.aplicarContextoVenta filtra por sucursalId vía aperturaCaja aunque useSucursal sea false', () => {
    const dao = new VentaDao();
    assert.equal(dao.useSucursal, false);

    const whereSucursal2 = dao.aplicarContextoVenta({ deletedAt: null }, 1, 2);
    assert.deepEqual(whereSucursal2.aperturaCaja, {
        is: { empresaId: 1, sucursalId: 2 },
    });

    const whereTodas = dao.aplicarContextoVenta({ deletedAt: null }, 1, 'todas');
    assert.deepEqual(whereTodas.aperturaCaja, {
        is: { empresaId: 1 },
    });
});

test('obtenerTotalesMovimientos excluye movimientos vinculados a ventas canceladas o pendientes de pago', async () => {
    const whereCapturados = [];
    const mockClient = {
        movimientoCaja: {
            aggregate: async ({ where }) => {
                whereCapturados.push(where);
                return { _sum: { monto: where.tipo === 'ENTRADA' ? 500 : 100 } };
            },
        },
    };

    const res = await obtenerTotalesMovimientos({
        aperturaCajaId: 4,
        soloEfectivo: false,
        client: mockClient,
    });

    assert.equal(res.totalEntradas, 500);
    assert.equal(res.totalSalidas, 100);
    assert.equal(res.balance, 400);
    assert.equal(whereCapturados.length, 2);
    for (const where of whereCapturados) {
        assert.deepEqual(where.OR, [
            { ventaId: null },
            { venta: { estado: { notIn: ['cancelada', 'cancelado', 'pendiente_pago'] } } },
        ]);
    }
});

test('AsistenciaController._construirRespuestaMiQr reporta PROGRAMADA cuando no hay activa pero sí futura', async () => {
    const controller = new AsistenciaController({
        clientes: {
            getByUser: async () => ({ id: 10, empresaId: 1, codigoQr: 'APX-TEST1234' }),
        },
        membresias: {
            getActivaPorCliente: async () => null,
            getProgramadasPorCliente: async () => ([
                {
                    id: 10,
                    fechaInicio: '2026-12-03T00:00:00.000Z',
                    fechaFin: '2026-12-09T00:00:00.000Z',
                    estadoMembresia: { nombre: 'Vigente' },
                    tipoMembresia: { nombre: 'Semanal' },
                },
            ]),
            getHistorialPorCliente: async () => [],
        },
    });

    const data = await controller._construirRespuestaMiQr(10, false);
    assert.equal(data.vigente, false);
    assert.equal(data.estadoAcceso, 'PROGRAMADA');
    assert.equal(data.mensaje, 'Membresía programada · Inicia el 03/12/2026');
    assert.equal(data.membresiasProgramadas.length, 1);
});

test('VentaDao.obtenerResumenVentasPorApertura incluye visitas con tarjeta y transferencia en totalCobrosDigitales', async () => {
    const dao = new VentaDao();
    const decimal = (v) => ({ toString: () => String(v), valueOf: () => Number(v) });
    const mockClient = {
        venta: {
            findMany: async () => [
                {
                    id: 1,
                    total: decimal('100.00'),
                    estado: 'completada',
                    metodoPagoId: 2,
                    metodoPago: { id: 2, nombre: 'Efectivo', codigo: 'EFECTIVO' },
                },
                {
                    id: 2,
                    total: decimal('250.00'),
                    estado: 'completada',
                    metodoPagoId: 4,
                    metodoPago: { id: 4, nombre: 'Mercado Pago', codigo: 'MERCADO_PAGO' },
                },
            ],
        },
        visita: {
            findMany: async () => [
                { id: 10, costo: decimal('80.00'), metodoPago: 'TARJETA' },
                { id: 11, costo: decimal('120.00'), metodoPago: 'TRANSFERENCIA' },
                { id: 12, costo: decimal('50.00'), metodoPago: 'EFECTIVO' },
            ],
        },
    };

    const resumen = await dao.obtenerResumenVentasPorApertura(8, mockClient);
    assert.equal(resumen.totalVentas, 350);
    assert.equal(resumen.totalVentasDigital, 250);
    assert.equal(resumen.visitasEfectivo, 50);
    assert.equal(resumen.visitasTarjeta, 80);
    assert.equal(resumen.visitasTransferencia, 120);
    assert.equal(resumen.totalVisitas, 250);
    assert.equal(resumen.totalCobrosDigitales, 450);
    assert.equal(resumen.totalIngresosDia, 600);
});

test('calcularExpiracionReservaMismoDia y adjuntarQrEntrega soportan reservas pagar al recoger del mismo día', () => {
    const fechaBase = new Date('2026-12-01T18:00:00.000Z'); // 12:00 PM Mexico City
    const finDia = calcularExpiracionReservaMismoDia(fechaBase, null);
    assert.equal(finDia.toISOString(), '2026-12-02T05:59:59.999Z');

    const cierre22 = calcularExpiracionReservaMismoDia(fechaBase, '22:00');
    assert.equal(cierre22.toISOString(), '2026-12-02T04:00:00.000Z');

    const dao = new VentaDao();
    const conQrReserva = dao.adjuntarQrEntrega({
        id: 55,
        folioVentaId: 55,
        estado: 'pendiente_pago',
        estadoEntrega: 'PENDIENTE_ENTREGA',
        transaccionesPago: [
            {
                proveedor: 'EFECTIVO',
                estado: 'PENDIENTE',
                metadatos: { reservaMostrador: true, expiresAt: finDia.toISOString() },
            },
        ],
    });
    assert.equal(conQrReserva.esReservaMostrador, true);
    assert.equal(conQrReserva.requiereCobro, true);
    assert.ok(conQrReserva.codigoQrEntrega?.startsWith('APEXGYM-TICKET|55|55|'));
    assert.equal(conQrReserva.reservaExpiraEn, finDia.toISOString());

    const mpPendiente = dao.adjuntarQrEntrega({
        id: 56,
        folioVentaId: 56,
        estado: 'pendiente_pago',
        estadoEntrega: 'PENDIENTE_ENTREGA',
        transaccionesPago: [
            {
                proveedor: 'MERCADO_PAGO',
                estado: 'PENDIENTE',
                metadatos: {},
            },
        ],
    });
    assert.equal(mpPendiente.esReservaMostrador, false);
    assert.equal(mpPendiente.codigoQrEntrega, null);
});
