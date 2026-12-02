import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseError } from '@tidbcloud/serverless';
import {
    BaseDao,
    crearPrismaParaRequest,
    obtenerPrismaActual,
    pool,
    prisma,
} from '../../dao/BaseDao.js';
import { contextStorage } from '../../middleware/contextoMiddleware.js';
import { convertTiDBError, mapArg, mapRow } from '../../utils/tidbServerlessAdapter.js';
import { obtenerOpcionesCookie } from '../../utils/utilesSeguridad.js';

after(() => pool.end());

test('prisma proxy y BaseDao resuelven el cliente por request desde contextStorage', async () => {
    const dao = new BaseDao('usuario');

    const clienteA = {
        usuario: {
            findFirst: async (args) => ({ origen: 'request-A', args }),
        },
        $transaction: async (fn) => fn('tx-A'),
    };
    const clienteB = {
        usuario: {
            findFirst: async (args) => ({ origen: 'request-B', args }),
        },
        $transaction: async (fn) => fn('tx-B'),
    };

    const [resA, resB] = await Promise.all([
        new Promise((resolve, reject) => {
            contextStorage.run({ empresaId: 1, sucursalId: 1, prisma: clienteA }, async () => {
                try {
                    const porProxy = await prisma.usuario.findFirst({ where: { id: 1 } });
                    const porDao = await dao.getById(1);
                    const tx = await prisma.$transaction((t) => t);
                    resolve({ porProxy, porDao, tx, actual: obtenerPrismaActual() });
                } catch (err) {
                    reject(err);
                }
            });
        }),
        new Promise((resolve, reject) => {
            contextStorage.run({ empresaId: 2, sucursalId: 3, prisma: clienteB }, async () => {
                try {
                    const porProxy = await prisma.usuario.findFirst({ where: { id: 2 } });
                    const porDao = await dao.getById(2);
                    const tx = await prisma.$transaction((t) => t);
                    resolve({ porProxy, porDao, tx, actual: obtenerPrismaActual() });
                } catch (err) {
                    reject(err);
                }
            });
        }),
    ]);

    assert.equal(resA.actual, clienteA);
    assert.equal(resA.porProxy.origen, 'request-A');
    assert.equal(resA.porDao.origen, 'request-A');
    assert.equal(resA.tx, 'tx-A');

    assert.equal(resB.actual, clienteB);
    assert.equal(resB.porProxy.origen, 'request-B');
    assert.equal(resB.porDao.origen, 'request-B');
    assert.equal(resB.tx, 'tx-B');
});

test('BaseDao mantiene compatibilidad con overrides manuales de model y prisma en tests', async () => {
    const dao = new BaseDao('servicio');
    dao.model = {
        findMany: async () => [{ id: 99, nombre: 'Mock' }],
    };

    const filas = await dao.getAll();
    assert.deepEqual(filas, [{ id: 99, nombre: 'Mock' }]);
});

test('PrismaClient ejecuta usuario.findFirst() y $transaction a través de PrismaTiDBServerless sobre HTTPS', async () => {
    const consultas = [];
    let commitLlamado = false;

    const mockConn = {
        getConfig: () => ({ database: 'apexgym' }),
        execute: async (sql, args, options) => {
            consultas.push({ sql, args, options });
            return {
                types: {
                    id: 'INT',
                    nombre: 'VARCHAR',
                    email: 'VARCHAR',
                    created_at: 'DATETIME',
                },
                rows: [[7, 'Admin Apex', 'admin@apexgym.test', '2026-12-02 03:30:00']],
                rowsAffected: 0,
                lastInsertId: null,
            };
        },
        begin: async () => ({
            execute: async (sql, args, options) => {
                consultas.push({ sql, args, options, tx: true });
                return {
                    types: { id: 'INT', email: 'VARCHAR' },
                    rows: [[7, 'admin@apexgym.test']],
                    rowsAffected: 0,
                    lastInsertId: null,
                };
            },
            commit: async () => {
                commitLlamado = true;
            },
            rollback: async () => {},
        }),
    };

    const cliente = await crearPrismaParaRequest(mockConn);
    try {
        const usuario = await cliente.usuario.findFirst({
            where: { email: 'admin@apexgym.test' },
            select: { id: true, nombre: true, email: true, createdAt: true },
        });

        assert.equal(usuario.id, 7);
        assert.equal(usuario.nombre, 'Admin Apex');
        assert.equal(usuario.email, 'admin@apexgym.test');
        assert.ok(usuario.createdAt instanceof Date);
        assert.equal(usuario.createdAt.toISOString(), '2026-12-02T03:30:00.000Z');
        assert.equal(consultas[0].options.arrayMode, true);
        assert.equal(consultas[0].options.fullResult, true);

        const enTx = await cliente.$transaction(async (tx) => {
            return tx.usuario.findFirst({
                where: { id: 7 },
                select: { id: true, email: true },
            });
        });

        assert.equal(enTx.id, 7);
        assert.equal(enTx.email, 'admin@apexgym.test');
        assert.equal(commitLlamado, true);
    } finally {
        await cliente.$disconnect();
    }
});

test('PrismaTiDBServerless mapea fechas, argumentos y error 1062 (P2002) correctamente', async () => {
    const fecha = new Date('2026-12-02T03:30:45.123Z');
    assert.equal(mapArg(fecha, { scalarType: 'datetime', dbType: 'DATETIME' }), '2026-12-02 03:30:45.123');
    assert.equal(mapArg(fecha, { scalarType: 'datetime', dbType: 'DATE' }), '2026-12-02');
    assert.deepEqual(mapRow([1, '2026-12-02 03:30:00'], ['INT', 'DATETIME']), [1, '2026-12-02T03:30:00+00:00']);

    const err1062 = new DatabaseError("Error 1062 (23000): Duplicate entry 'admin' for key 'usuarios.username'", 400, {
        code: '1062',
        message: "Error 1062 (23000): Duplicate entry 'admin' for key 'usuarios.username'",
    });
    const mapeado = convertTiDBError(err1062);
    assert.equal(mapeado.kind, 'UniqueConstraintViolation');
    assert.deepEqual(mapeado.constraint, { index: 'username' });

    const mockConnError = {
        getConfig: () => ({ database: 'apexgym' }),
        execute: async () => {
            throw err1062;
        },
    };
    const cliente = await crearPrismaParaRequest(mockConnError);
    try {
        await assert.rejects(
            () => cliente.usuario.findFirst({ where: { id: 1 } }),
            (err) => err?.code === 'P2002'
        );
    } finally {
        await cliente.$disconnect();
    }
});

test('obtenerOpcionesCookie usa SameSite=None + Secure en HTTPS y Lax en HTTP local', () => {
    const prod = obtenerOpcionesCookie(
        { headers: { origin: 'https://apexgym.sprm.dpdns.org' } },
        { maxAge: 3600 }
    );
    assert.deepEqual(prod, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 3600,
    });

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
        const local = obtenerOpcionesCookie({ headers: { origin: 'http://localhost:5173' } });
        assert.deepEqual(local, {
            httpOnly: true,
            secure: false,
            sameSite: 'lax',
            path: '/',
        });
    } finally {
        if (prevNodeEnv === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = prevNodeEnv;
        }
    }
});
