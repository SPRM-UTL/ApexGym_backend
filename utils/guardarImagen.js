import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function esEntornoRemotoSinDisco() {
    return (
        typeof WebSocketPair !== 'undefined' ||
        process.env.CLOUDFLARE === 'true' ||
        process.env.NODE_ENV === 'production'
    );
}

async function obtenerCredencialesCloudinary() {
    let envSource = null;
    if (typeof WebSocketPair !== 'undefined') {
        try {
            const { env } = await import('cloudflare:workers');
            envSource = env;
        } catch {
            envSource = null;
        }
    }

    const cloudName = (envSource?.CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    const apiKey = (envSource?.CLOUDINARY_API_KEY || process.env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = (envSource?.CLOUDINARY_API_SECRET || process.env.CLOUDINARY_API_SECRET || '').trim();

    return { cloudName, apiKey, apiSecret };
}

async function subirBase64ACloudinary(imagenData, modulo, { fetchImpl = fetch, credenciales } = {}) {
    const { cloudName, apiKey, apiSecret } = credenciales ?? await obtenerCredencialesCloudinary();
    if (!cloudName || !apiKey || !apiSecret) {
        throw new Error(
            'Faltan credenciales de Cloudinary (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) para guardar imágenes en producción.'
        );
    }

    const folder = `apexgym/${modulo}`;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const firma = crypto
        .createHash('sha1')
        .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
        .digest('hex');

    const body = new FormData();
    body.append('file', imagenData);
    body.append('folder', folder);
    body.append('timestamp', timestamp);
    body.append('api_key', apiKey);
    body.append('signature', firma);

    const resp = await fetchImpl(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
        method: 'POST',
        body,
    });

    if (!resp.ok) {
        const detalle = await resp.text().catch(() => resp.statusText);
        throw new Error(`No se pudo subir la imagen a Cloudinary (${resp.status}): ${detalle}`);
    }

    const json = await resp.json();
    return json?.secure_url || json?.url || null;
}

/**
 * Guarda una imagen en formato base64:
 * - En Cloudflare Workers / producción la sube a Cloudinary vía HTTPS (sin escribir en disco).
 * - En desarrollo local la guarda en /public/imagenes/{modulo}/.
 * - Si ya es una URL (/imagenes/, /uploads/, http:// o https://), la conserva sin cambios.
 *
 * @param {string} imagenData - Data URL base64 o URL/ruta existente.
 * @param {string} modulo - Nombre de la subcarpeta del módulo (ej. "empleados").
 * @param {object} [opciones] - Opciones opcionales (inyección para pruebas).
 * @returns {Promise<string | null>}
 */
export async function guardarImagenServidor(imagenData, modulo = 'general', opciones = {}) {
    if (!imagenData || typeof imagenData !== 'string') return null;

    const valor = imagenData.trim();
    if (
        valor.startsWith('/imagenes/') ||
        valor.startsWith('/uploads/') ||
        valor.startsWith('https://') ||
        valor.startsWith('http://')
    ) {
        return valor;
    }

    // Verificar si es un string base64 tipo Data URL
    const match = valor.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
    if (!match) return null;

    const usarCloudinary = opciones.forzarCloudinary ?? esEntornoRemotoSinDisco();
    if (usarCloudinary) {
        return subirBase64ACloudinary(valor, modulo, opciones);
    }

    const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
    const base64Data = match[2];
    const buffer = Buffer.from(base64Data, 'base64');

    // Calcular __dirname en tiempo de ejecución para compatibilidad con Cloudflare Workers
    const __filename = import.meta.url ? fileURLToPath(import.meta.url) : '';
    const __dirname = __filename ? path.dirname(__filename) : process.cwd();

    const carpetaModulo = path.join(__dirname, '../public/imagenes', modulo);
    if (!fs.existsSync(carpetaModulo)) {
        fs.mkdirSync(carpetaModulo, { recursive: true });
    }

    const nombreArchivo = `img_${Date.now()}.${extension}`;
    const rutaAbsoluta = path.join(carpetaModulo, nombreArchivo);

    fs.writeFileSync(rutaAbsoluta, buffer);

    return `/imagenes/${modulo}/${nombreArchivo}`;
}