import { connect, DatabaseError } from '@tidbcloud/serverless';
import { ColumnTypeEnum, DriverAdapterError } from '@prisma/driver-adapter-utils';

const ADAPTER_NAME = '@apexgym/prisma-adapter-tidb-serverless';

const EXECUTE_OPTIONS = {
    arrayMode: true,
    fullResult: true,
    decoders: {
        // Prisma 7 espera cadenas JSON sin pre-parsear para ColumnTypeEnum.Json
        JSON: (raw) => raw,
    },
};

function mapColumnType(typeName) {
    const normalized = typeof typeName === 'string' ? typeName.toUpperCase() : '';
    switch (normalized) {
        case 'TINYINT':
        case 'UNSIGNED TINYINT':
        case 'SMALLINT':
        case 'UNSIGNED SMALLINT':
        case 'MEDIUMINT':
        case 'UNSIGNED MEDIUMINT':
        case 'INT':
        case 'YEAR':
        case 'NULL':
            return ColumnTypeEnum.Int32;
        case 'UNSIGNED INT':
        case 'BIGINT':
        case 'UNSIGNED BIGINT':
            return ColumnTypeEnum.Int64;
        case 'FLOAT':
            return ColumnTypeEnum.Float;
        case 'DOUBLE':
            return ColumnTypeEnum.Double;
        case 'DECIMAL':
        case 'NEWDECIMAL':
            return ColumnTypeEnum.Numeric;
        case 'DATE':
            return ColumnTypeEnum.Date;
        case 'TIME':
            return ColumnTypeEnum.Time;
        case 'DATETIME':
        case 'TIMESTAMP':
            return ColumnTypeEnum.DateTime;
        case 'CHAR':
        case 'VARCHAR':
        case 'TINYTEXT':
        case 'TEXT':
        case 'MEDIUMTEXT':
        case 'LONGTEXT':
            return ColumnTypeEnum.Text;
        case 'ENUM':
            return ColumnTypeEnum.Enum;
        case 'SET':
            return ColumnTypeEnum.Set;
        case 'JSON':
            return ColumnTypeEnum.Json;
        case 'BIT':
        case 'BINARY':
        case 'VARBINARY':
        case 'TINYBLOB':
        case 'BLOB':
        case 'MEDIUMBLOB':
        case 'LONGBLOB':
        case 'GEOMETRY':
            return ColumnTypeEnum.Bytes;
        default:
            return ColumnTypeEnum.Text;
    }
}

function formatDateTime(date) {
    const pad = (n, z = 2) => String(n).padStart(z, '0');
    const ms = date.getUTCMilliseconds();
    return (
        `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
        `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}` +
        (ms ? `.${String(ms).padStart(3, '0')}` : '')
    );
}

function formatDate(date) {
    const pad = (n, z = 2) => String(n).padStart(z, '0');
    return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function formatTime(date) {
    const pad = (n, z = 2) => String(n).padStart(z, '0');
    const ms = date.getUTCMilliseconds();
    return (
        `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}` +
        (ms ? `.${String(ms).padStart(3, '0')}` : '')
    );
}

function normalizeDateTimeOutput(value) {
    if (typeof value !== 'string') {
        return value;
    }
    const isoCandidate = value.includes('T')
        ? (/[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`)
        : `${value.replace(' ', 'T')}Z`;
    const parsed = new Date(isoCandidate);
    if (Number.isNaN(parsed.getTime())) {
        return value;
    }
    return parsed.toISOString().replace(/(\.000)?Z$/, '+00:00');
}

export function mapArg(arg, argType) {
    if (arg === null || arg === undefined) {
        return null;
    }
    if (typeof arg === 'string' && argType?.scalarType === 'bigint') {
        return BigInt(arg);
    }
    if (typeof arg === 'string' && argType?.scalarType === 'datetime') {
        const parsed = new Date(arg);
        if (!Number.isNaN(parsed.getTime())) {
            arg = parsed;
        }
    }
    if (arg instanceof Date) {
        const dbType = argType?.dbType?.toUpperCase();
        if (dbType === 'DATE' || dbType === 'NEWDATE') {
            return formatDate(arg);
        }
        if (dbType === 'TIME' || dbType === 'TIME2') {
            return formatTime(arg);
        }
        return formatDateTime(arg);
    }
    if (typeof arg === 'string' && argType?.scalarType === 'bytes') {
        return typeof Buffer !== 'undefined'
            ? Uint8Array.from(Buffer.from(arg, 'base64'))
            : Uint8Array.from(atob(arg), (c) => c.charCodeAt(0));
    }
    if (ArrayBuffer.isView(arg)) {
        return new Uint8Array(arg.buffer, arg.byteOffset, arg.byteLength);
    }
    return arg;
}

export function mapRow(row, rawTypes) {
    const values = Array.isArray(row) ? row : Object.values(row);
    return values.map((value, idx) => {
        if (value === null || value === undefined) {
            return null;
        }
        const type = typeof rawTypes[idx] === 'string' ? rawTypes[idx].toUpperCase() : '';
        if (type === 'DATETIME' || type === 'TIMESTAMP') {
            return normalizeDateTimeOutput(value);
        }
        if (typeof value === 'bigint') {
            return value.toString();
        }
        return value;
    });
}

function extractMysqlErrno(error) {
    const rawCode = error?.details?.code;
    if (typeof rawCode === 'number' && Number.isFinite(rawCode)) {
        return rawCode;
    }
    if (typeof rawCode === 'string' && /^\d+$/.test(rawCode)) {
        return Number(rawCode);
    }
    const msg = String(error?.details?.message || error?.message || '');
    const match = msg.match(/Error\s+(\d{4})\b/i);
    return match ? Number(match[1]) : null;
}

export function convertTiDBError(error) {
    const message = String(error?.details?.message || error?.message || 'Error desconocido de TiDB Serverless');
    const errno = extractMysqlErrno(error);

    if (errno !== null) {
        const base = {
            originalCode: String(errno),
            originalMessage: message,
        };
        switch (errno) {
            case 1062: {
                const rawKey = message.split(' ').pop()?.split("'").at(1);
                const keyParts = rawKey?.split('.');
                const table = keyParts && keyParts.length > 1 ? keyParts.slice(0, -1).join('.') : undefined;
                const index = keyParts?.at(-1);
                return {
                    ...base,
                    kind: 'UniqueConstraintViolation',
                    constraint: index !== undefined ? { index } : undefined,
                    table,
                };
            }
            case 1451:
            case 1452: {
                const field = message.match(/FOREIGN KEY \(`([^`]+)`\)/i)?.[1];
                return {
                    ...base,
                    kind: 'ForeignKeyConstraintViolation',
                    constraint: field ? { fields: [field] } : undefined,
                };
            }
            case 1048:
            case 1364: {
                const field = message.match(/Column '([^']+)'/i)?.[1] || message.match(/Field '([^']+)'/i)?.[1];
                return {
                    ...base,
                    kind: 'NullConstraintViolation',
                    constraint: field ? { fields: [field] } : undefined,
                };
            }
            case 1049:
                return { ...base, kind: 'DatabaseDoesNotExist' };
            case 1044:
                return { ...base, kind: 'DatabaseAccessDenied' };
            case 1045:
                return { ...base, kind: 'AuthenticationFailed' };
            case 1146: {
                const table = message.match(/Table '([^']+)'/i)?.[1]?.split('.').pop();
                return { ...base, kind: 'TableDoesNotExist', table };
            }
            case 1054: {
                const column = message.match(/Unknown column '([^']+)'/i)?.[1];
                return { ...base, kind: 'ColumnNotFound', column };
            }
            case 1406:
                return { ...base, kind: 'LengthMismatch' };
            case 1264:
                return { ...base, kind: 'ValueOutOfRange', cause: message };
            case 1213:
                return { ...base, kind: 'TransactionWriteConflict' };
            case 1040:
            case 1203:
                return { ...base, kind: 'TooManyConnections', cause: message };
            default:
                return {
                    ...base,
                    kind: 'mysql',
                    code: errno,
                    message,
                    state: 'HY000',
                };
        }
    }

    if (error instanceof DatabaseError || typeof error?.status === 'number') {
        if (error.status === 401 || error.status === 403) {
            return {
                originalCode: String(error.status),
                originalMessage: message,
                kind: 'AuthenticationFailed',
            };
        }
        return {
            originalCode: String(error.status),
            originalMessage: message,
            kind: 'mysql',
            code: error.status,
            message,
            state: 'HY000',
        };
    }

    throw error;
}

class TiDBQueryable {
    provider = 'mysql';
    adapterName = ADAPTER_NAME;

    constructor(client) {
        this.client = client;
    }

    async queryRaw(query) {
        const result = await this.performIO(query);
        const typesMap = result?.types ?? {};
        const columnNames = Object.keys(typesMap);
        const rawTypes = Object.values(typesMap);
        const columnTypes = rawTypes.map(mapColumnType);
        const rows = Array.isArray(result?.rows)
            ? result.rows.map((row) => mapRow(row, rawTypes))
            : [];

        return {
            columnNames,
            columnTypes,
            rows,
            lastInsertId: result?.lastInsertId ?? undefined,
        };
    }

    async executeRaw(query) {
        const result = await this.performIO(query);
        return Number(result?.rowsAffected ?? 0);
    }

    async performIO(query) {
        const args = Array.isArray(query.args) && query.args.length > 0
            ? query.args.map((arg, idx) => mapArg(arg, query.argTypes?.[idx]))
            : null;
        try {
            return await this.client.execute(query.sql, args, EXECUTE_OPTIONS);
        } catch (error) {
            throw new DriverAdapterError(convertTiDBError(error));
        }
    }
}

class TiDBTransaction extends TiDBQueryable {
    constructor(tx, options) {
        super(tx);
        this.options = options;
        // TiDB Cloud Serverless rechaza peticiones HTTP concurrentes sobre la misma TiDB-Session (49900001).
        this._queue = Promise.resolve();
    }

    enqueue(task) {
        const run = this._queue.then(task, task);
        this._queue = run.then(
            () => {},
            () => {}
        );
        return run;
    }

    performIO(query) {
        return this.enqueue(() => super.performIO(query));
    }

    async commit() {
        return this.enqueue(async () => {
            try {
                await this.client.commit();
            } catch (error) {
                throw new DriverAdapterError(convertTiDBError(error));
            }
        });
    }

    async rollback() {
        return this.enqueue(async () => {
            try {
                await this.client.rollback();
            } catch (error) {
                throw new DriverAdapterError(convertTiDBError(error));
            }
        });
    }

    async createSavepoint(name) {
        await this.executeRaw({ sql: `SAVEPOINT ${name}`, args: [], argTypes: [] });
    }

    async rollbackToSavepoint(name) {
        await this.executeRaw({ sql: `ROLLBACK TO ${name}`, args: [], argTypes: [] });
    }

    async releaseSavepoint(name) {
        await this.executeRaw({ sql: `RELEASE SAVEPOINT ${name}`, args: [], argTypes: [] });
    }
}

class PrismaTiDBServerlessAdapter extends TiDBQueryable {
    constructor(connection, database, rawConfig = null) {
        super(connection);
        this.database = database;
        this.rawConfig = rawConfig;
    }

    async performIO(query) {
        // Fuera de transacción, cada consulta usa una sesión HTTP independiente cuando hay config
        // para permitir Promise.all() reales sin colisión de TiDB-Session (y sin subrequests extra).
        if (!this.rawConfig) {
            return super.performIO(query);
        }
        const args = Array.isArray(query.args) && query.args.length > 0
            ? query.args.map((arg, idx) => mapArg(arg, query.argTypes?.[idx]))
            : null;
        try {
            const statelessConn = connect(this.rawConfig);
            return await statelessConn.execute(query.sql, args, EXECUTE_OPTIONS);
        } catch (error) {
            throw new DriverAdapterError(convertTiDBError(error));
        }
    }

    executeScript() {
        throw new Error('executeScript no está implementado para TiDB Serverless');
    }

    getConnectionInfo() {
        return {
            schemaName: this.database,
            supportsRelationJoins: false,
        };
    }

    async startTransaction(isolationLevel) {
        const txOptions = {};
        if (isolationLevel) {
            if (isolationLevel !== 'READ COMMITTED' && isolationLevel !== 'REPEATABLE READ') {
                throw new DriverAdapterError({
                    kind: 'InvalidIsolationLevel',
                    level: isolationLevel,
                });
            }
            txOptions.isolation = isolationLevel;
        }

        try {
            const tx = await this.client.begin(txOptions);
            return new TiDBTransaction(tx, { usePhantomQuery: true });
        } catch (error) {
            throw new DriverAdapterError(convertTiDBError(error));
        }
    }

    async dispose() {
        // Las conexiones HTTP serverless no mantienen sockets TCP abiertos.
    }
}

/**
 * Factory de Driver Adapter compatible con Prisma 7 sobre @tidbcloud/serverless (HTTPS).
 * Acepta una configuración de conexión ({ url } o { host, username, password, database })
 * o una instancia Connection ya construida (útil en pruebas).
 */
export class PrismaTiDBServerless {
    provider = 'mysql';
    adapterName = ADAPTER_NAME;

    constructor(configOrConnection) {
        if (configOrConnection && typeof configOrConnection.execute === 'function') {
            this.connection = configOrConnection;
            this.rawConfig = null;
            this.database = configOrConnection.getConfig?.()?.database;
        } else {
            this.rawConfig = configOrConnection;
            this.connection = connect(configOrConnection);
            this.database = this.connection.getConfig?.()?.database ?? configOrConnection?.database;
        }
    }

    async connect() {
        return new PrismaTiDBServerlessAdapter(this.connection, this.database, this.rawConfig);
    }
}
