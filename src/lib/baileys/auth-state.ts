import {
  initAuthCreds,
  BufferJSON,
  proto,
} from "@whiskeysockets/baileys";
import type {
  AuthenticationCreds,
  AuthenticationState,
  SignalDataTypeMap,
} from "@whiskeysockets/baileys";
import { prisma } from "@/lib/db";

// Custom auth state ke PostgreSQL — pengganti useMultiFileAuthState yang
// DILARANG untuk produksi (terlalu banyak I/O file). Generik mengikuti
// SignalDataTypeMap, jadi otomatis support key v7 (lid-mapping, device-list,
// tctoken, dst). Buffer di-serialize lewat BufferJSON.

// Helper: object plain (Prisma Json) -> bentuk dengan Buffer dipulihkan.
function reviveBuffers<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value), BufferJSON.reviver) as T;
}

// Helper: nilai dengan Buffer -> object plain siap simpan ke kolom Json.
function serializeBuffers(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value, BufferJSON.replacer));
}

export interface PostgresAuthState {
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  clearAll: () => Promise<void>;
}

export async function usePostgresAuthState(
  botId: string,
): Promise<PostgresAuthState> {
  const row = await prisma.botSession.findUnique({ where: { botId } });
  const creds: AuthenticationCreds = row
    ? reviveBuffers<AuthenticationCreds>(row.creds)
    : initAuthCreds();

  const saveCreds = async () => {
    const data = serializeBuffers(creds) as object;
    await prisma.botSession.upsert({
      where: { botId },
      create: { botId, creds: data as never },
      update: { creds: data as never },
    });
  };

  const keys: AuthenticationState["keys"] = {
    get: async (type, ids) => {
      const rows = await prisma.botSignalKey.findMany({
        where: { botId, type, keyId: { in: ids } },
      });
      const result: { [id: string]: SignalDataTypeMap[typeof type] } = {};
      for (const r of rows) {
        let value = reviveBuffers<unknown>(r.value);
        // app-state-sync-key perlu di-rehydrate jadi proto message.
        if (type === "app-state-sync-key" && value) {
          value = proto.Message.AppStateSyncKeyData.fromObject(value as object);
        }
        result[r.keyId] = value as SignalDataTypeMap[typeof type];
      }
      return result;
    },
    set: async (data) => {
      const ops: Promise<unknown>[] = [];
      for (const type in data) {
        const category = data[type as keyof typeof data];
        if (!category) continue;
        for (const id in category) {
          const value = category[id];
          if (value) {
            const serialized = serializeBuffers(value);
            ops.push(
              prisma.botSignalKey.upsert({
                where: { botId_type_keyId: { botId, type, keyId: id } },
                create: { botId, type, keyId: id, value: serialized as never },
                update: { value: serialized as never },
              }),
            );
          } else {
            ops.push(
              prisma.botSignalKey.deleteMany({
                where: { botId, type, keyId: id },
              }),
            );
          }
        }
      }
      await Promise.all(ops);
    },
  };

  return {
    state: { creds, keys },
    saveCreds,
    clearAll: async () => {
      await prisma.$transaction([
        prisma.botSignalKey.deleteMany({ where: { botId } }),
        prisma.botSession.deleteMany({ where: { botId } }),
      ]);
    },
  };
}
