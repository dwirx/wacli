import { Database } from "bun:sqlite";
import { databasePath } from "../../core/config/store";
import { initializeSchema } from "./schema";

export function openDatabase(storeDir: string): Database {
  const db = new Database(databasePath(storeDir), {
    create: true,
    strict: true,
  });
  initializeSchema(db);
  return db;
}
