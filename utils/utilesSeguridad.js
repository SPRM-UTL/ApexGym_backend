import bcrypt from 'bcryptjs';

export function encriptarContrasena(contrasena) {
    const saltRounds = 10;
    const salt = bcrypt.genSaltSync(saltRounds);
    const hash = bcrypt.hashSync(contrasena, salt);
    return hash;
}

export function verificarContrasena(contrasena, hash) {
    return bcrypt.compareSync(contrasena, hash);
}

/**
 * Construye las opciones de la cookie de sesión:
 * - En producción / Cloudflare Workers / HTTPS usa SameSite=None + Secure=true
 *   para permitir cookies entre frontend y backend en dominios distintos (cross-site).
 * - En desarrollo HTTP local usa SameSite=Lax + Secure=false.
 */
export function obtenerOpcionesCookie(req, extras = {}) {
    const esHttps =
        process.env.NODE_ENV === 'production' ||
        typeof WebSocketPair !== 'undefined' ||
        req?.secure === true ||
        req?.headers?.['x-forwarded-proto'] === 'https' ||
        String(req?.headers?.origin || '').startsWith('https://');

    return {
        httpOnly: true,
        secure: esHttps,
        sameSite: esHttps ? 'none' : 'lax',
        path: '/',
        ...extras,
    };
}