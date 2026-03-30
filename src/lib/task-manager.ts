import { TermindDatabase } from '../db/database.js';
import { TaskSession, CommandInTask, TagExtractor } from './semantic-memory.js';

/**
 * Semantic search over command history and tasks
 */
export class SemanticSearch {
  constructor(private db: TermindDatabase) {}

  /**
   * Search for tasks/sessions by natural language query
   * Examples: "what happened when staging broke", "deploy workflow", "git push sequences"
   */
  public async searchByQuery(query: string): Promise<TaskSession[]> {
    const searchTerms = this.tokenizeQuery(query);
    const tasks = await this.db.getTaskSessions();

    if (!tasks || tasks.length === 0) {
      return [];
    }

    // Score each task based on relevance
    const scoredTasks = tasks.map((task) => {
      let score = 0;

      // Tag matching
      for (const term of searchTerms) {
        if (task.tags.some((tag) => tag.toLowerCase().includes(term.toLowerCase()))) {
          score += 2;
        }
      }

      // Command matching
      for (const term of searchTerms) {
        const matchingCommands = task.commands.filter((c) =>
          c.command.toLowerCase().includes(term.toLowerCase())
        );
        score += matchingCommands.length;
      }

      // Description matching
      if (task.description) {
        for (const term of searchTerms) {
          if (task.description.toLowerCase().includes(term.toLowerCase())) {
            score += 1.5;
          }
        }
      }

      return { task, score };
    });

    return scoredTasks
      .filter((st) => st.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((st) => st.task);
  }

  /**
   * Search by tags
   */
  public async searchByTags(tags: string[]): Promise<TaskSession[]> {
    const tasks = await this.db.getTaskSessions();

    if (!tasks || tasks.length === 0) {
      return [];
    }

    return tasks.filter((task) => tags.some((tag) => task.tags.includes(tag)));
  }

  /**
   * Find tasks in a specific time range
   */
  public async searchByTimeRange(startTime: number, endTime: number): Promise<TaskSession[]> {
    const tasks = await this.db.getTaskSessions();

    if (!tasks || tasks.length === 0) {
      return [];
    }

    return tasks.filter((task) => task.startTime >= startTime && task.startTime <= endTime);
  }

  /**
   * Find tasks in a specific directory
   */
  public async searchByDirectory(directory: string): Promise<TaskSession[]> {
    const tasks = await this.db.getTaskSessions();

    if (!tasks || tasks.length === 0) {
      return [];
    }

    return tasks.filter((task) =>
      task.directory?.toLowerCase().includes(directory.toLowerCase())
    );
  }

  /**
   * Tokenize natural language query
   */
  private tokenizeQuery(query: string): string[] {
    return query
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length > 2);
  }
}

/**
 * Task manager for creating and managing semantic sessions
 */
export class TaskManager {
  private currentSession: TaskSession | null = null;
  private sessionStartTime: number = 0;
  private sessionCommands: CommandInTask[] = [];

  constructor(private db: TermindDatabase) {}

  /**
   * Start a new task session
   */
  public startSession(name: string, description?: string, initialDir?: string): void {
    this.sessionStartTime = Date.now();
    this.sessionCommands = [];

    this.currentSession = {
      name,
      description,
      tags: [],
      directory: initialDir,
      startTime: this.sessionStartTime,
      commands: [],
    };
  }

  /**
   * Add a command to the current session
   */
  public addCommandToSession(
    commandId: number,
    command: string,
    timestamp: number,
    exitCode: number
  ): void {
    if (!this.currentSession) {
      this.startSession('unnamed', undefined, process.cwd());
    }

    const commandInTask: CommandInTask = {
      commandId,
      command,
      timestamp,
      exitCode,
      order: this.sessionCommands.length,
    };

    this.sessionCommands.push(commandInTask);
  }

  /**
   * End current session and save it
   */
  public async endSession(name?: string): Promise<TaskSession | null> {
    if (!this.currentSession) {
      return null;
    }

    const session = {
      ...this.currentSession,
      name: name || this.currentSession.name,
      endTime: Date.now(),
      commands: this.sessionCommands,
    };

    // Auto-generate tags
    const commandTexts = this.sessionCommands.map((c) => c.command);
    const autoTags = TagExtractor.generateTags(
      commandTexts,
      this.sessionStartTime,
      this.currentSession.directory
    );

    session.tags = [...new Set([...session.tags, ...autoTags])];

    // Save to database
    await this.db.saveTaskSession(session);

    this.currentSession = null;
    this.sessionCommands = [];

    return session;
  }

  /**
   * Get current session
   */
  public getCurrentSession(): TaskSession | null {
    return this.currentSession;
  }

  /**
   * Get all sessions
   */
  public async getAllSessions(): Promise<TaskSession[]> {
    return (await this.db.getTaskSessions()) || [];
  }

  /**
   * Get recent sessions
   */
  public async getRecentSessions(limit: number = 10): Promise<TaskSession[]> {
    const sessions = await this.getAllSessions();
    return sessions
      .sort((a, b) => (b.endTime || b.startTime) - (a.endTime || a.startTime))
      .slice(0, limit);
  }

  /**
   * Rename a session
   */
  public async renameSession(sessionId: number, newName: string): Promise<void> {
    await this.db.updateTaskSession(sessionId, { name: newName });
  }

  /**
   * Add tags to a session
   */
  public async addTagsToSession(sessionId: number, tags: string[]): Promise<void> {
    const session = await this.db.getTaskSession(sessionId);
    if (session) {
      const newTags = [...new Set([...session.tags, ...tags])];
      await this.db.updateTaskSession(sessionId, { tags: newTags });
    }
  }
}
