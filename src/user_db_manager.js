import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

let llmDatabases = new Map(); // userId -> db connection

export async function getUserDatabase(userId) {
    // Check if we already have a connection for this user
    if (llmDatabases.has(userId)) {
        return llmDatabases.get(userId);
    }

    // Create/open database for this user
    const db = await open({
        filename: `./llmdb_${userId}.sqlite`,
        driver: sqlite3.Database
    });

    await db.exec(`
        CREATE TABLE IF NOT EXISTS todos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            titel TEXT NOT NULL,
            beschreibung TEXT,
            benutzer TEXT NOT NULL,
            prioritaet TEXT CHECK(prioritaet IN ('niedrig', 'mittel', 'hoch')) DEFAULT 'mittel',
            status TEXT CHECK(status IN ('offen', 'in_bearbeitung', 'erledigt')) DEFAULT 'offen',
            faellig_am DATE,
            zeitrahmen TEXT CHECK(zeitrahmen IN ('heute', 'diese_woche', 'spaeter')) DEFAULT 'heute',
            erstellt_am DATETIME DEFAULT CURRENT_TIMESTAMP,
            erledigt_am DATETIME
        )
    `);

    llmDatabases.set(userId, db);
    return db;
}
