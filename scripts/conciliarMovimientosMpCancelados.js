import { prisma } from '../dao/BaseDao.js';

const applyArg = process.argv.find((arg) => arg.startsWith('--apply='));
const requestedIds = applyArg
    ? applyArg.slice('--apply='.length).split(',').map(Number).filter(Number.isSafeInteger)
    : [];

try {
    if (requestedIds.length > 0) {
        const resultado = await prisma.$transaction(async (tx) => {
            const filas = await tx.movimientoCaja.findMany({
                where: { id: { in: requestedIds }, estado: 'PENDIENTE', tipo: 'ENTRADA', origen: 'COBRO_VENTA', deletedAt: null },
                include: { venta: { select: { id: true, estado: true } }, transaccionPago: { select: { id: true, estado: true } } },
            });
            let actualizados = 0;
            const omitidos = [];
            for (const fila of filas) {
                const ventaCancelada = ['cancelada', 'cancelado', 'expirada', 'expirado'].includes(String(fila.venta?.estado ?? '').toLowerCase());
                if (fila.transaccionPago?.estado === 'APROBADO' || !ventaCancelada) {
                    omitidos.push({ id: fila.id, motivo: fila.transaccionPago?.estado === 'APROBADO' ? 'transacción APROBADA' : 'venta no cancelada/expirada' });
                    continue;
                }
                const cambio = await tx.movimientoCaja.updateMany({
                    where: { id: fila.id, estado: 'PENDIENTE' },
                    data: {
                        estado: 'ANULADO',
                        observaciones: [fila.observaciones, 'Conciliación histórica: venta cancelada/expirada y pago no aprobado.'].filter(Boolean).join(' | '),
                    },
                });
                actualizados += cambio.count;
            }
            return { actualizados, omitidos };
        });
        console.log(JSON.stringify({ modo: 'aplicar', idsSolicitados: requestedIds, ...resultado }, null, 2));
    } else {
        const movimiento74 = await prisma.movimientoCaja.findUnique({
            where: { id: 74 },
            include: {
                venta: { select: { id: true, estado: true, motivoCancelacion: true } },
                transaccionPago: { select: { id: true, estado: true, proveedor: true } },
            },
        });
        const movimientos = await prisma.movimientoCaja.findMany({
            where: { estado: 'PENDIENTE', tipo: 'ENTRADA', origen: 'COBRO_VENTA', deletedAt: null },
            include: {
                venta: { select: { id: true, estado: true } },
                transaccionPago: { select: { id: true, estado: true, proveedor: true } },
            },
            orderBy: { id: 'asc' },
        });
        const protegidosAprobados = movimientos.filter((m) => m.transaccionPago?.estado === 'APROBADO');
        const candidatos = movimientos.filter((m) => (
            m.transaccionPago?.estado !== 'APROBADO'
            && ['cancelada', 'cancelado', 'expirada', 'expirado'].includes(String(m.venta?.estado ?? '').toLowerCase())
        ));
        const resumir = (m) => ({
            movimientoId: m.id,
            ventaId: m.ventaId,
            ventaEstado: m.venta?.estado ?? null,
            transaccionPagoId: m.transaccionPagoId,
            proveedor: m.transaccionPago?.proveedor ?? null,
            transaccionEstado: m.transaccionPago?.estado ?? null,
            monto: String(m.monto),
            concepto: m.concepto,
        });
        console.log(JSON.stringify({
            modo: 'solo_lectura',
            movimiento74: movimiento74 ? { id: movimiento74.id, estado: movimiento74.estado, ventaId: movimiento74.ventaId, venta: movimiento74.venta, transaccionPagoId: movimiento74.transaccionPagoId, transaccionPago: movimiento74.transaccionPago } : null,
            candidatos: candidatos.map(resumir),
            protegidosTransaccionAprobada: protegidosAprobados.map(resumir),
            totalCandidatos: candidatos.length,
            totalProtegidos: protegidosAprobados.length,
        }, null, 2));
    }
} finally {
    await prisma.$disconnect();
}
