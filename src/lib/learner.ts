import { TermindDatabase, CommandPattern } from '../db/database.js';

export interface WorkflowPattern {
  name: string;
  commands: string[];
  frequency: number;
  lastUsed: number;
}

export class WorkflowLearner {
  private db: TermindDatabase;
  private sequenceLength: number = 3; // Learn patterns of 3+ commands

  constructor(database: TermindDatabase) {
    this.db = database;
  }

  /**
   * Learn workflows from command history
   * Analyzes sequences of commands to identify patterns
   */
  public async learnWorkflows(): Promise<WorkflowPattern[]> {
    const commands = await this.db.getRecentCommands(1000);
    const workflows: Map<string, WorkflowPattern> = new Map();

    // Analyze command sequences
    for (let i = 0; i < commands.length - this.sequenceLength; i++) {
      const sequence = commands.slice(i, i + this.sequenceLength);
      const sequenceKey = sequence.join(' → ');

      if (!workflows.has(sequenceKey)) {
        workflows.set(sequenceKey, {
          name: sequenceKey,
          commands: sequence,
          frequency: 0,
          lastUsed: Date.now(),
        });
      }

      const workflow = workflows.get(sequenceKey)!;
      workflow.frequency++;
    }

    // Track patterns in database for future predictions
    for (const workflow of workflows.values()) {
      if (workflow.frequency >= 2) {
        // Only save patterns that occur at least twice
        try {
          const pattern: CommandPattern = {
            pattern: workflow.commands[0],
            frequency: workflow.frequency,
            lastSeen: workflow.lastUsed,
            nextCommands: workflow.commands.slice(1),
          };
          await this.db.addPattern(pattern);
        } catch (error) {
          // Pattern might already exist, continue
        }
      }
    }

    // Return top workflows by frequency
    return Array.from(workflows.values())
      .filter((w) => w.frequency >= 2)
      .sort((a, b) => b.frequency - a.frequency)
      .slice(0, 10);
  }

  /**
   * Analyze and suggest workflow optimizations
   */
  public async suggestOptimizations(): Promise<string[]> {
    const suggestions: string[] = [];
    const patterns = await this.db.getPatterns();

    // Suggestion 1: Commands that are always together should be macros
    for (const pattern of patterns) {
      if (pattern.frequency >= 5 && pattern.nextCommands.length > 0) {
        suggestions.push(
          `Consider creating a macro for "${pattern.pattern}" → "${pattern.nextCommands[0]}" (used ${pattern.frequency} times)`
        );
      }
    }

    // Suggestion 2: Long command sequences
    const longPatterns = patterns.filter(
      (p) => p.nextCommands.length >= 3 && p.frequency >= 3
    );
    if (longPatterns.length > 0) {
      suggestions.push(
        `You have ${longPatterns.length} complex workflows that could be automated with macros`
      );
    }

    return suggestions.slice(0, 5);
  }
}
