/**
 * Semantic memory models for task-based command grouping
 */

export interface TaskSession {
  id?: number;
  name: string;
  description?: string;
  tags: string[];
  directory?: string;
  startTime: number;
  endTime?: number;
  commands: CommandInTask[];
  metadata?: Record<string, unknown>;
}

export interface CommandInTask {
  commandId: number;
  command: string;
  timestamp: number;
  exitCode: number;
  order: number;
}

export interface SemanticTag {
  id?: number;
  tag: string;
  frequency: number;
  category: 'directory' | 'time' | 'command' | 'pattern' | 'user_defined';
  createdAt: number;
}

export interface TaskCluster {
  id: string;
  name: string;
  description: string;
  taskIds: number[];
  commonTags: string[];
  averageCommandCount: number;
  lastActivity: number;
}

/**
 * Extract tags from commands and metadata
 */
export class TagExtractor {
  /**
   * Extract directory from command (cd, git, npm, etc)
   */
  static extractDirectory(command: string, currentDir?: string): string | null {
    // Look for cd commands
    const cdMatch = command.match(/^cd\s+(.+?)(?:\s+[&|;]|$)/);
    if (cdMatch) {
      return cdMatch[1].trim();
    }

    // Look for git clone with directory
    const cloneMatch = command.match(/git\s+clone.*?\s+(.+?)(?:\s+[&|;]|$)/);
    if (cloneMatch) {
      return cloneMatch[1].trim();
    }

    return currentDir || null;
  }

  /**
   * Extract action tags from commands
   */
  static extractActionTags(command: string): string[] {
    const tags: Set<string> = new Set();

    // Build-related
    if (/npm\s+(run\s+)?build|gradle\s+build|make/.test(command)) tags.add('build');
    if (/npm\s+test|jest|vitest|pytest/.test(command)) tags.add('test');
    if (/npm\s+start|yarn\s+start|npm\s+run\s+dev/.test(command)) tags.add('dev');

    // Deployment
    if (/deploy|push\s+to|kubectl|docker\s+push|npm\s+publish/.test(command))
      tags.add('deploy');
    if (/staging|prod|production/.test(command)) tags.add('production');

    // Version control
    if (/git\s+(push|pull|commit|merge|rebase)/.test(command)) tags.add('vcs');
    if (/git\s+clone/.test(command)) tags.add('setup');

    // Setup/initialization
    if (/npm\s+install|yarn\s+install|pip\s+install|bundle\s+install/.test(command))
      tags.add('setup');
    if (/git\s+init|npm\s+init|terraform\s+init/.test(command)) tags.add('init');

    // Debugging
    if (/debug|log|trace|error/.test(command)) tags.add('debug');

    // Database
    if (/psql|mysql|mongo|redis|db\s+migrate/.test(command)) tags.add('database');

    // Docker
    if (/docker/.test(command)) tags.add('docker');

    // Infrastructure/DevOps
    if (/terraform|ansible|kubernetes|k8s|helm/.test(command)) tags.add('infra');

    return Array.from(tags);
  }

  /**
   * Extract time-based tags
   */
  static extractTimeTags(timestamp: number): string[] {
    const date = new Date(timestamp);
    const hour = date.getHours();

    const tags: string[] = [];

    // Time of day
    if (hour < 6) tags.push('late-night');
    else if (hour < 12) tags.push('morning');
    else if (hour < 17) tags.push('afternoon');
    else if (hour < 21) tags.push('evening');
    else tags.push('night');

    // Day of week
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    tags.push(days[date.getDay()]);

    return tags;
  }

  /**
   * Generate semantic tags for a command sequence
   */
  static generateTags(
    commands: string[],
    timestamp?: number,
    directory?: string
  ): string[] {
    const tags: Set<string> = new Set();

    // Extract from each command
    for (const cmd of commands) {
      TagExtractor.extractActionTags(cmd).forEach((t) => tags.add(t));
    }

    // Extract directory
    if (directory) {
      const dirTag = directory
        .split('/')
        .pop()
        ?.toLowerCase()
        .replace(/[^a-z0-9-]/g, '-');
      if (dirTag) tags.add(`dir:${dirTag}`);
    }

    // Extract time
    if (timestamp) {
      TagExtractor.extractTimeTags(timestamp).forEach((t) => tags.add(t));
    }

    return Array.from(tags);
  }
}

/**
 * Simple clustering algorithm for commands
 */
export class TaskClusterer {
  /**
   * Calculate similarity between two command sequences (0-1)
   */
  static calculateSimilarity(commands1: string[], commands2: string[]): number {
    if (commands1.length === 0 || commands2.length === 0) return 0;

    const set1 = new Set(commands1);
    const set2 = new Set(commands2);

    const intersection = new Set([...set1].filter((x) => set2.has(x)));
    const union = new Set([...set1, ...set2]);

    return union.size === 0 ? 0 : intersection.size / union.size; // Jaccard similarity
  }

  /**
   * Cluster tasks by similarity and tags
   */
  static clusterTasks(
    tasks: TaskSession[],
    similarityThreshold: number = 0.5
  ): TaskCluster[] {
    if (tasks.length === 0) return [];

    const clusters: TaskCluster[] = [];
    const assigned = new Set<number>();

    for (const task of tasks) {
      if (assigned.has(task.id!)) continue;

      const clusterId = `cluster_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const clusterTasks = [task];
      assigned.add(task.id!);

      const taskCommands = task.commands.map((c) => c.command);

      // Find similar tasks
      for (const otherTask of tasks) {
        if (assigned.has(otherTask.id!)) continue;

        const otherCommands = otherTask.commands.map((c) => c.command);
        const similarity = TaskClusterer.calculateSimilarity(taskCommands, otherCommands);

        // Also check tag overlap
        const commonTags = task.tags.filter((t) => otherTask.tags.includes(t)).length;
        const tagSimilarity = commonTags / Math.max(task.tags.length, otherTask.tags.length);

        const combinedSimilarity = (similarity + tagSimilarity) / 2;

        if (combinedSimilarity >= similarityThreshold) {
          clusterTasks.push(otherTask);
          assigned.add(otherTask.id!);
        }
      }

      const allTags = new Set<string>();
      clusterTasks.forEach((t) => t.tags.forEach((tag) => allTags.add(tag)));

      const cluster: TaskCluster = {
        id: clusterId,
        name: task.name.split(' ')[0] || 'unnamed',
        description: `${clusterTasks.length} similar tasks`,
        taskIds: clusterTasks.map((t) => t.id!),
        commonTags: Array.from(allTags),
        averageCommandCount:
          clusterTasks.reduce((sum, t) => sum + t.commands.length, 0) / clusterTasks.length,
        lastActivity: Math.max(...clusterTasks.map((t) => t.endTime || t.startTime)),
      };

      clusters.push(cluster);
    }

    return clusters.sort((a, b) => b.lastActivity - a.lastActivity);
  }
}
