import 'dotenv/config';
import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

function esEntornoCloudflareWorkers() {
    return typeof WebSocketPair !== 'undefined';
}

function parsearCuentaServicio(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
        const cuenta = JSON.parse(raw);
        if (!cuenta?.project_id || !cuenta?.client_email || !cuenta?.private_key) {
            console.error('[Firebase] FIREBASE_SERVICE_ACCOUNT_JSON no contiene project_id, client_email o private_key.');
            return null;
        }
        return cuenta;
    } catch {
        console.error('[Firebase] FIREBASE_SERVICE_ACCOUNT_JSON no es un JSON válido (si lo subiste por PowerShell, usa archivo o JSON en una sola línea).');
        return null;
    }
}

async function obtenerCuentaServicioEnRuntime() {
    let raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw && esEntornoCloudflareWorkers()) {
        try {
            const { env } = await import('cloudflare:workers');
            raw = env?.FIREBASE_SERVICE_ACCOUNT_JSON;
        } catch {
            raw = null;
        }
    }
    return parsearCuentaServicio(raw);
}

function base64Url(input) {
    return Buffer.from(input)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}

let cacheAccessToken = { token: null, expiraEn: 0, clientEmail: null };

async function obtenerGoogleAccessToken(cuenta, fetchImpl = fetch) {
    const ahora = Math.floor(Date.now() / 1000);
    if (
        cacheAccessToken.token &&
        cacheAccessToken.clientEmail === cuenta.client_email &&
        cacheAccessToken.expiraEn > ahora + 60
    ) {
        return cacheAccessToken.token;
    }

    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = base64Url(JSON.stringify({
        iss: cuenta.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: ahora,
        exp: ahora + 3600,
    }));
    const unsigned = `${header}.${payload}`;
    const privateKey = String(cuenta.private_key).replace(/\\n/g, '\n');
    const firma = crypto
        .createSign('RSA-SHA256')
        .update(unsigned)
        .sign(privateKey, 'base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

    const assertion = `${unsigned}.${firma}`;
    const body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
    });

    const resp = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
    });
    if (!resp.ok) {
        const detalle = await resp.text().catch(() => resp.statusText);
        throw new Error(`No se pudo obtener access_token OAuth2 para FCM (${resp.status}): ${detalle}`);
    }
    const json = await resp.json();
    cacheAccessToken = {
        token: json.access_token,
        expiraEn: ahora + Number(json.expires_in || 3600),
        clientEmail: cuenta.client_email,
    };
    return json.access_token;
}

function mapearCodigoErrorFcmV1(errorBody) {
    const details = Array.isArray(errorBody?.error?.details) ? errorBody.error.details : [];
    const fcmError = details.find((d) => d?.errorCode)?.errorCode;
    if (fcmError === 'UNREGISTERED') return 'messaging/registration-token-not-registered';
    if (fcmError === 'INVALID_ARGUMENT') return 'messaging/invalid-registration-token';
    return 'messaging/internal-error';
}

function crearMessagingHttpV1Workers() {
    return {
        async sendEachForMulticast({ tokens = [], notification, data }) {
            const cuenta = await obtenerCuentaServicioEnRuntime();
            if (!cuenta || tokens.length === 0) {
                return { successCount: 0, responses: [] };
            }

            const accessToken = await obtenerGoogleAccessToken(cuenta);
            const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(cuenta.project_id)}/messages:send`;

            let successCount = 0;
            const responses = [];
            for (const token of tokens) {
                const resp = await fetch(endpoint, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        message: {
                            token,
                            notification,
                            data,
                        },
                    }),
                });

                if (resp.ok) {
                    successCount += 1;
                    responses.push({ success: true });
                } else {
                    const errJson = await resp.json().catch(() => null);
                    responses.push({
                        success: false,
                        error: { code: mapearCodigoErrorFcmV1(errJson) },
                    });
                }
            }

            return { successCount, responses };
        },
    };
}

let firebaseMessagingInstancia = null;

if (esEntornoCloudflareWorkers()) {
    // En Cloudflare Workers se usa FCM HTTP v1 nativo con fetch() y lectura perezosa en runtime
    // para evitar crashes en top-level (error 1105) e incompatibilidades del SDK firebase-admin.
    firebaseMessagingInstancia = crearMessagingHttpV1Workers();
} else {
    try {
        const cuentaServicio = parsearCuentaServicio(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
        const appPredeterminada = getApps().find((app) => app.name === '[DEFAULT]');
        const firebaseApp = appPredeterminada ?? (cuentaServicio
            ? initializeApp({ credential: cert(cuentaServicio) })
            : null);
        firebaseMessagingInstancia = firebaseApp ? getMessaging(firebaseApp) : null;
    } catch (error) {
        console.error('[Firebase] Error al inicializar Firebase Admin:', error?.message ?? error);
        firebaseMessagingInstancia = null;
    }
}

export const firebaseMessaging = firebaseMessagingInstancia;
