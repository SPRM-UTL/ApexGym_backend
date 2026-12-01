import crypto from 'node:crypto';

const TICKET_QR_SECRET = process.env.QR_SECRET || process.env.JWT_SECRET || 'apexgym-qr-signing-key-2026';

export function firmarPayloadQrTicket(ventaId, folioId = ventaId) {
    const idVenta = Number(ventaId);
    const idFolio = Number(folioId || ventaId);
    const base = `APEXGYM-TICKET|${idVenta}|${idFolio}`;
    const firma = crypto
        .createHmac('sha256', TICKET_QR_SECRET)
        .update(base)
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();
    return `${base}|${firma}`;
}

export function verificarPayloadQrTicket(rawCodigo) {
    const texto = String(rawCodigo ?? '').trim();
    if (!texto) {
        throw Object.assign(new Error('Debe proporcionar un código de ticket o QR válido'), { status: 400 });
    }

    if (texto.startsWith('APEXGYM-TICKET|')) {
        const partes = texto.split('|');
        if (partes.length !== 4) {
            throw Object.assign(new Error('Formato de QR de ticket no válido'), { status: 400 });
        }
        const [, ventaStr, folioStr, firmaRecibida] = partes;
        const ventaId = Number(ventaStr);
        const folioId = Number(folioStr);
        if (!Number.isSafeInteger(ventaId) || ventaId <= 0 || !Number.isSafeInteger(folioId) || folioId <= 0) {
            throw Object.assign(new Error('El QR de ticket contiene identificadores no válidos'), { status: 400 });
        }
        const esperada = firmarPayloadQrTicket(ventaId, folioId).split('|')[3];
        if (String(firmaRecibida ?? '').trim().toUpperCase() !== esperada) {
            throw Object.assign(new Error('El código QR del ticket es inválido o fue alterado'), { status: 400 });
        }
        return { valido: true, ventaId, folioId, esQrFirmado: true };
    }

    const limpio = texto.replace(/^#?APX-/i, '').replace(/^#/, '').trim();
    const idNumerico = Number(limpio);
    if (Number.isSafeInteger(idNumerico) && idNumerico > 0) {
        return { valido: true, ventaId: null, folioId: idNumerico, idAlterno: idNumerico, esQrFirmado: false };
    }

    throw Object.assign(new Error('El código no corresponde a un ticket de compra válido'), { status: 400 });
}
