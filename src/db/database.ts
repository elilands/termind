import sqlite3 from 'sqlite3';
import { homedir } from 'os';
import { join } from 'path';
import { mkdirSync } from 'fs';
import type { TaskSession } from '../lib/semantic-memory.js';

export interface CommandRecord {
  id?: number;
  command: string;
  timestamp: number;
  exitCode: number;
  context?: string;
  duration?: number;
}

export interface CommandPattern {
  id?: number;
  pattern: string;
  frequency: number;
  lastSeen: number;
  nextCommands: string[];
}

export class TermindDatabase {
  private db: sqlite3.Database;
  private initialized: boolean = false;

  constructor() {
    const dbDir = join(homedir(), '.termind');
    const dbPath = join(dbDir, 'history.db');

    // Create directory if it doesn't exist
    mkdirSync(dbDir, { recursive: true });

    this.db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Error opening database:', err);
      }
    });

    this.initializeSchema();
  }

  private initializeSchema(): void {
    // Create tables if they don't exist
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS commands (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        command TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        exitCode INTEGER,
        context TEXT,
        duration INTEGER
      );

      CREATE TABLE IF NOT EXISTS patterns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pattern TEXT UNIQUE NOT NULL,
        frequency INTEGER DEFAULT 1,
        lastSeen INTEGER NOT NULL,
        nextCommands TEXT DEFAULT '[]'
      );

      CREATE TABLE IF NOT EXISTS macros (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        commands TEXT NOT NULL,
        created INTEGER NOT NULL,
        parameters TEXT DEFAULT '[]'
      );

      CREATE TABLE IF NOT EXISTS task_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        tags TEXT DEFAULT '[]',
        directory TEXT,
        startTime INTEGER NOT NULL,
        endTime INTEGER,
        metadata TEXT DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS task_commands (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        taskId INTEGER NOT NULL,
        commandId INTEGER NOT NULL,
        command TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        exitCode INTEGER,
        commandOrder INTEGER NOT NULL,
        FOREIGN KEY (taskId) REFERENCES task_sessions(id)
      );

      CREATE INDEX IF NOT EXISTS idx_commands_timestamp 
        ON commands(timestamp DESC);
      
      CREATE INDEX IF NOT EXISTS idx_patterns_frequency 
        ON patterns(frequency DESC);

      CREATE INDEX IF NOT EXISTS idx_task_sessions_startTime
        ON task_sessions(startTime DESC);

      CREATE INDEX IF NOT EXISTS idx_task_commands_taskId
        ON task_commands(taskId);
    `);
    this.initialized = true;
  }

  public addCommand(record: CommandRecord): Promise<number> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT INTO commands (command, timestamp, exitCode, context, duration) VALUES (?, ?, ?, ?, ?)',
        [
          record.command,
          record.timestamp || Date.now(),
          record.exitCode,
          record.context || null,
          record.duration || null,
        ],
        function (err: Error | null) {
          if (err) reject(err);
          else resolve(this.lastID as number);
        }
      );
    });
  }

  public getCommands(limit: number = 100): Promise<CommandRecord[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT id, command, timestamp, exitCode, context, duration FROM commands ORDER BY timestamp DESC LIMIT ?',
        [limit],
        (err: Error | null, rows?: CommandRecord[]) => {
          if (err) reject(err);
          else resolve((rows || []) as CommandRecord[]);
        }
      );
    });
  }

  public getRecentCommands(count: number = 10): Promise<string[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT command FROM commands ORDER BY timestamp DESC LIMIT ?',
        [count],
        (err: Error | null, rows?: Array<{ command: string }>) => {
          if (err) reject(err);
          else resolve(
            ((rows || []) as Array<{ command: string }>).map((r) => r.command)
          );
        }
      );
    });
  }

  public addPattern(pattern: CommandPattern): Promise<number> {
    return new Promise((resolve, reject) => {
      const nextCommandsJson = JSON.stringify(pattern.nextCommands || []);
      this.db.run(
        'INSERT OR REPLACE INTO patterns (pattern, frequency, lastSeen, nextCommands) VALUES (?, ?, ?, ?)',
        [
          pattern.pattern,
          pattern.frequency || 1,
          pattern.lastSeen || Date.now(),
          nextCommandsJson,
        ],
        function (err: Error | null) {
          if (err) reject(err);
          else resolve(this.lastID as number);
        }
      );
    });
  }

  public updatePattern(pattern: CommandPattern): Promise<number> {
    return new Promise((resolve, reject) => {
      const nextCommandsJson = JSON.stringify(pattern.nextCommands || []);
      this.db.run(
        'UPDATE patterns SET frequency = frequency + 1, lastSeen = ?, nextCommands = ? WHERE pattern = ?',
        [pattern.lastSeen || Date.now(), nextCommandsJson, pattern.pattern],
        function (err: Error | null) {
          if (err) reject(err);
          else resolve(pattern.id || -1);
        }
      );
    });
  }

  public getPatterns(limit: number = 50): Promise<CommandPattern[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT id, pattern, frequency, lastSeen, nextCommands FROM patterns ORDER BY frequency DESC LIMIT ?',
        [limit],
        (
          err: Error | null,
          rows?: Array<{
            id: number;
            pattern: string;
            frequency: number;
            lastSeen: number;
            nextCommands: string;
          }>
        ) => {
          if (err) reject(err);
          else {
            const patterns = ((rows || []) as Array<{
              id: number;
              pattern: string;
              frequency: number;
              lastSeen: number;
              nextCommands: string;
            }>).map((r) => ({
              id: r.id,
              pattern: r.pattern,
              frequency: r.frequency,
              lastSeen: r.lastSeen,
              nextCommands: JSON.parse(r.nextCommands || '[]'),
            }));
            resolve(patterns);
          }
        }
      );
    });
  }

  // ===================== TASK SESSIONS =====================

  public saveTaskSession(session: TaskSession): Promise<number> {
    return new Promise((resolve, reject) => {
      const tagsJson = JSON.stringify(session.tags);
      const metadataJson = JSON.stringify(session.metadata || {});
      const db = this.db;
      let taskId = 0;

      this.db.run(
        'INSERT INTO task_sessions (name, description, tags, directory, startTime, endTime, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          session.name,
          session.description || null,
          tagsJson,
          session.directory || null,
          session.startTime,
          session.endTime || null,
          metadataJson,
        ],
        function (err: Error | null) {
          if (err) {
            reject(err);
            return;
          }

          taskId = this.lastID as number;

          // Save associated commands
          if (!session.commands || session.commands.length === 0) {
            resolve(taskId);
            return;
          }

          let completed = 0;
          let hasError = false;

          session.commands.forEach((cmd) => {
            db.run(
              'INSERT INTO task_commands (taskId, commandId, command, timestamp, exitCode, commandOrder) VALUES (?, ?, ?, ?, ?, ?)',
              [
                taskId,
                cmd.commandId,
                cmd.command,
                cmd.timestamp,
                cmd.exitCode,
                cmd.order,
              ],
              (err: Error | null) => {
                if (err && !hasError) {
                  hasError = true;
                  reject(err);
                  return;
                }

                completed++;
                if (completed === session.commands!.length && !hasError) {
                  resolve(taskId);
                }
              }
            );
          });
        }
      );
    });
  }

  public getTaskSession(taskId: number): Promise<TaskSession | null> {
    return new Promise((resolve, reject) => {
      this.db.get(
        'SELECT * FROM task_sessions WHERE id = ?',
        [taskId],
        (
          err: Error | null,
          row?: {
            id: number;
            name: string;
            description: string;
            tags: string;
            directory: string;
            startTime: number;
            endTime: number;
            metadata: string;
          }
        ) => {
          if (err) reject(err);
          else if (!row) resolve(null);
          else {
            // Get associated commands
            this.db.all(
              'SELECT commandId, command, timestamp, exitCode, commandOrder FROM task_commands WHERE taskId = ? ORDER BY commandOrder',
              [taskId],
              (
                cmdErr: Error | null,
                commands?: Array<{
                  commandId: number;
                  command: string;
                  timestamp: number;
                  exitCode: number;
                  commandOrder: number;
                }>
              ) => {
                if (cmdErr) reject(cmdErr);
                else {
                  const session: TaskSession = {
                    id: row.id,
                    name: row.name,
                    description: row.description,
                    tags: JSON.parse(row.tags || '[]'),
                    directory: row.directory,
                    startTime: row.startTime,
                    endTime: row.endTime,
                    commands: (commands || []).map((c) => ({
                      commandId: c.commandId,
                      command: c.command,
                      timestamp: c.timestamp,
                      exitCode: c.exitCode,
                      order: c.commandOrder,
                    })),
                    metadata: JSON.parse(row.metadata || '{}'),
                  };
                  resolve(session);
                }
              }
            );
          }
        }
      );
    });
  }

  public getTaskSessions(): Promise<TaskSession[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT id FROM task_sessions ORDER BY startTime DESC',
        (err: Error | null, rows?: Array<{ id: number }>) => {
          if (err) reject(err);
          else {
            const sessionPromises = (rows || []).map((row) =>
              this.getTaskSession(row.id)
            );

            Promise.all(sessionPromises)
              .then((sessions) => resolve(sessions.filter((s) => s !== null) as TaskSession[]))
              .catch(reject);
          }
        }
      );
    });
  }

  public updateTaskSession(
    taskId: number,
    updates: Partial<TaskSession>
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const fields: string[] = [];
      const values: unknown[] = [];

      if (updates.name !== undefined) {
        fields.push('name = ?');
        values.push(updates.name);
      }
      if (updates.description !== undefined) {
        fields.push('description = ?');
        values.push(updates.description);
      }
      if (updates.tags !== undefined) {
        fields.push('tags = ?');
        values.push(JSON.stringify(updates.tags));
      }
      if (updates.endTime !== undefined) {
        fields.push('endTime = ?');
        values.push(updates.endTime);
      }

      if (fields.length === 0) {
        resolve();
        return;
      }

      values.push(taskId);

      this.db.run(
        `UPDATE task_sessions SET ${fields.join(', ')} WHERE id = ?`,
        values,
        (err: Error | null) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  public close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}
