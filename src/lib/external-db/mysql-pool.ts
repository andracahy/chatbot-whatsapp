import mysql from "mysql2/promise";

// Pool MySQL untuk DB EKSTERNAL (smartjmp, alvamitra) — terpisah dari Postgres
// utama (Prisma). Skema DB ini dikelola tim lain; kita hanya konsumen.
//
// Pool di-cache di globalThis (pola sama prisma/io/aiService): custom server &
// Next API routes = instance modul berbeda → tanpa cache akan bikin pool ganda
// & menghabiskan koneksi. Lihat decisions/003.

export type MysqlDbKey = "smartjmp" | "alvamitra";

const globalForMysql = globalThis as unknown as {
  mysqlPools?: Map<MysqlDbKey, mysql.Pool>;
};

function cache(): Map<MysqlDbKey, mysql.Pool> {
  if (!globalForMysql.mysqlPools) globalForMysql.mysqlPools = new Map();
  return globalForMysql.mysqlPools;
}

/**
 * Ambil/buat pool dari connection URL di env. Lazy: error jelas bila env belum
 * diisi (app tetap boot walau DB eksternal belum dikonfigurasi).
 * Format URL: `mysql://user:pass@host:3306/dbname`.
 */
export function getMysqlPool(key: MysqlDbKey, envVar: string): mysql.Pool {
  const pools = cache();
  const existing = pools.get(key);
  if (existing) return existing;

  const uri = process.env[envVar];
  if (!uri) {
    throw new Error(
      `${envVar} belum diisi di .env (koneksi MySQL "${key}" tidak tersedia)`,
    );
  }

  const pool = mysql.createPool({
    uri,
    waitForConnections: true,
    connectionLimit: 5, // konservatif: ini DB milik tim lain, jangan rakus koneksi
    connectTimeout: 8000, // jangan menggantung bila DB eksternal tak terjangkau
    enableKeepAlive: true,
    namedPlaceholders: true, // query pakai :nama → aman dari SQL injection
  });
  pools.set(key, pool);
  return pool;
}
