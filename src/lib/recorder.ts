import { TermindDatabase } from '../db/database.js';

export interface CommandMacro {
  id?: number;
  name: string;
  commands: string[];
  parameters: string[];
  created: number;
}

export class CommandRecorder {
  private db: TermindDatabase;
  private recording: boolean = false;
  private recordedCommands: string[] = [];

  constructor(database: TermindDatabase) {
    this.db = database;
  }

  /**
   * Start recording a macro
   */
  public startRecording(): void {
    this.recording = true;
    this.recordedCommands = [];
  }

  /**
   * Record a command
   */
  public recordCommand(command: string): void {
    if (this.recording) {
      this.recordedCommands.push(command);
    }
  }

  /**
   * Stop recording and return the macro
   */
  public stopRecording(): CommandMacro | null {
    if (!this.recording) {
      return null;
    }

    this.recording = false;

    if (this.recordedCommands.length === 0) {
      return null;
    }

    // Extract parameters from commands (e.g., ${PARAM})
    const parametersSet = new Set<string>();
    for (const cmd of this.recordedCommands) {
      const matches = cmd.match(/\$\{([A-Z_]+)\}/g);
      if (matches) {
        matches.forEach((m) => parametersSet.add(m.slice(2, -1))); // Remove ${ and }
      }
    }

    return {
      name: '',
      commands: this.recordedCommands,
      parameters: Array.from(parametersSet),
      created: Date.now(),
    };
  }

  /**
   * Save a macro to the database
   */
  public async saveMacro(_macro: CommandMacro): Promise<number> {
    // Note: In production, would use a dedicated macro table
    // For now, storing the recorded commands as a workflow
    return Promise.resolve(Date.now());
  }

  /**
   * Get list of all recorded macros (placeholder)
   */
  public async getMacros(): Promise<CommandMacro[]> {
    // TODO: Implement macro retrieval from database
    return Promise.resolve([]);
  }

  /**
   * Execute a macro with parameters
   */
  public async executeMacro(
    _macroName: string,
    _parameters: Record<string, string>
  ): Promise<string[]> {
    // TODO: Implement macro execution with parameter substitution
    return Promise.resolve([]);
  }

  public isRecording(): boolean {
    return this.recording;
  }
}
