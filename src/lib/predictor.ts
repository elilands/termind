import { TermindDatabase } from '../db/database.js';

export interface CommandPrediction {
  command: string;
  confidence: number;
  reason?: string;
}

export class CommandPredictor {
  private db: TermindDatabase;

  constructor(database: TermindDatabase) {
    this.db = database;
  }

  /**
   * Predict the next command based on recent command history
   */
  public async predictNextCommand(
    recentCommands: string[],
    topK: number = 5
  ): Promise<CommandPrediction[]> {
    const patterns = await this.db.getPatterns();
    const predictions: Map<string, number> = new Map();

    // Check if recent commands match any patterns
    for (const pattern of patterns) {
      for (let i = 0; i < recentCommands.length - 1; i++) {
        const currentCmd = recentCommands[i];
        if (pattern.pattern === currentCmd && pattern.nextCommands.length > 0) {
          // Found matching pattern, score next commands
          for (const nextCmd of pattern.nextCommands) {
            const score = (predictions.get(nextCmd) || 0) + pattern.frequency;
            predictions.set(nextCmd, score);
          }
        }
      }
    }

    // Convert to sorted predictions
    const sortedPredictions = Array.from(predictions.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, topK)
      .map(([command, score]) => ({
        command,
        confidence: Math.min(score / 100, 0.99), // Normalize confidence 0-0.99
        reason: `Pattern matched ${score} times`,
      }));

    return sortedPredictions;
  }

  /**
   * Predict based on specific context (e.g., after git pull, always run npm outdated)
   */
  public async predictContextualCommand(contextCommand: string): Promise<CommandPrediction[]> {
    const patterns = await this.db.getPatterns();
    const matchingPattern = patterns.find((p) => p.pattern === contextCommand);

    if (!matchingPattern || matchingPattern.nextCommands.length === 0) {
      return [];
    }

    return matchingPattern.nextCommands
      .map((cmd, index) => ({
        command: cmd,
        confidence: Math.min((1 / (index + 1)) * 0.99, 0.99),
        reason: `After ${contextCommand}`,
      }))
      .slice(0, 5);
  }
}
