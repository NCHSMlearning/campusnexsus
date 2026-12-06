import * as SQLite from "expo-sqlite";

const dbPromise = SQLite.openDatabaseAsync("josdor-offline.db");

export async function initialiseOfflineStore() {
  const db = await dbPromise;
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS pending_operations (
      id TEXT PRIMARY KEY NOT NULL,
      entity TEXT NOT NULL,
      operation TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'pending'
    );
  `);
}

export async function queueOfflineOperation(entity: string, operation: string, payload: unknown) {
  const db = await dbPromise;
  const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  await db.runAsync(
    "INSERT INTO pending_operations (id, entity, operation, payload, created_at) VALUES (?, ?, ?, ?, ?)",
    id, entity, operation, JSON.stringify(payload), new Date().toISOString()
  );
  return id;
}

export async function getPendingOperations() {
  const db = await dbPromise;
  return db.getAllAsync<{id:string; entity:string; operation:string; payload:string; created_at:string}>(
    "SELECT id, entity, operation, payload, created_at FROM pending_operations WHERE sync_status = 'pending' ORDER BY created_at"
  );
}
