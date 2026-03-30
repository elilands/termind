import chalk from 'chalk';
import type { TaskSession, CommandInTask } from '../lib/semantic-memory.js';

/**
 * Simple TUI panel for displaying task recipes and selecting commands
 */
export class RecipePanel {
  /**
   * Display a list of recent recipes/tasks
   */
  static displayRecipeList(tasks: TaskSession[], maxDisplay: number = 10): void {
    if (tasks.length === 0) {
      console.log(chalk.yellow('📚 No recipes found'));
      return;
    }

    console.log(chalk.cyan.bold('\n📚 Recent Recipes\n'));

    tasks.slice(0, maxDisplay).forEach((task: TaskSession, index: number) => {
      const number = chalk.grey(`${index + 1}.`);
      const name = chalk.green.bold(task.name);
      const commandCount = chalk.grey(`(${task.commands.length} cmds)`);
      const tags = task.tags.slice(0, 3).map((t: string) => chalk.blue.dim(`#${t}`)).join(' ');

      const duration = task.endTime ? task.endTime - task.startTime : 0;
      const durationStr =
        duration > 0
          ? chalk.dim(` • ${(duration / 1000).toFixed(1)}s`)
          : chalk.dim(' • ongoing');

      console.log(`  ${number} ${name} ${commandCount}${durationStr}`);
      console.log(`     ${tags}`);
    });

    console.log();
  }

  /**
   * Display a single task's commands
   */
  static displayTaskCommands(task: TaskSession, showLineNumbers: boolean = true): void {
    console.log(chalk.cyan.bold(`\n📋 ${task.name}`));

    if (task.description) {
      console.log(chalk.grey(`   ${task.description}`));
    }

    console.log(chalk.grey(`   Tags: ${task.tags.join(', ')}`));
    console.log();

    task.commands.forEach((cmd: CommandInTask, index: number) => {
      const lineNum = showLineNumbers ? chalk.grey(`${(index + 1).toString().padStart(2)}.`) : '';
      const statusIcon =
        cmd.exitCode === 0 ? chalk.green('✓') : chalk.red('✗');

      console.log(`   ${lineNum} ${statusIcon} ${chalk.white.dim(cmd.command)}`);
    });

    console.log();
  }

  /**
   * Display task cluster overview
   */
  static displayClusterSummary(
    clusterName: string,
    taskCount: number,
    commonTags: string[],
    avgCommands: number
  ): void {
    console.log(chalk.cyan.bold(`\n🎯 Cluster: ${clusterName}`));
    console.log(chalk.grey(`   Tasks: ${taskCount}`));
    console.log(chalk.grey(`   Avg Commands: ${avgCommands.toFixed(1)}`));
    console.log(chalk.grey(`   Common Tags: ${commonTags.slice(0, 5).join(', ')}`));
    console.log();
  }

  /**
   * Display search results
   */
  static displaySearchResults(query: string, results: TaskSession[], maxShow: number = 5): void {
    console.log(chalk.cyan.bold(`\n🔍 Search Results for "${query}"`));

    if (results.length === 0) {
      console.log(chalk.yellow('   No tasks found'));
      console.log();
      return;
    }

    results.slice(0, maxShow).forEach((task, index) => {
      const number = chalk.grey(`${index + 1}.`);
      const name = chalk.green(task.name);
      const cmds = chalk.grey(`${task.commands.length} commands`);

      console.log(`   ${number} ${name} ${cmds}`);
    });

    if (results.length > maxShow) {
      console.log(chalk.grey(`   ... and ${results.length - maxShow} more`));
    }

    console.log();
  }

  /**
   * Display a template for creating a new recipe from an existing one
   */
  static displayRecipeTemplate(task: TaskSession): string[][] {
    const template: string[][] = [];

    task.commands.forEach((cmd) => {
      const parts = this.parseCommandForParameters(cmd.command);
      template.push(parts);
    });

    this.printTemplate(template);
    return template;
  }

  /**
   * Parse command and identify potential parameters
   */
  private static parseCommandForParameters(command: string): string[] {
    // Simple heuristic: split by spaces and identify potential parameters
    const parts = command.split(' ');

    return parts.map((part) => {
      // Look for version numbers, hashes, file paths, etc.
      if (
        /^v\d+\.\d+/.test(part) || // version
        /^[a-f0-9]{7,}/.test(part) || // git hash
        /^[./]/.test(part) || // file path
        /^\$/.test(part) // environment variable
      ) {
        return `[${part}]`;
      }
      return part;
    });
  }

  /**
   * Print command template with parameter hints
   */
  private static printTemplate(template: string[][]): void {
    console.log(chalk.cyan.bold('\n📝 Command Template\n'));

    template.forEach((parts: string[], index: number) => {
      const command = parts
        .map((p: string) => (p.startsWith('[') ? chalk.yellow(p) : p))
        .join(' ');
      console.log(`   ${index + 1}. ${command}`);
    });

    console.log();
  }

  /**
   * Display stats about tasks
   */
  static displayStats(tasks: TaskSession[]): void {
    if (tasks.length === 0) {
      console.log(chalk.yellow('No task data available'));
      return;
    }

    const totalCommands = tasks.reduce((sum, t) => sum + t.commands.length, 0);

    const allTags = new Set<string>();
    tasks.forEach((t: TaskSession) => t.tags.forEach((tag: string) => allTags.add(tag)));

    const mostCommonTag = this.getMostCommonTag(tasks);

    console.log(chalk.cyan.bold('\n📊 Task Statistics\n'));
    console.log(chalk.grey(`   Total Tasks: ${tasks.length}`));
    console.log(chalk.grey(`   Total Commands: ${totalCommands}`));
    console.log(chalk.grey(`   Unique Tags: ${allTags.size}`));
    console.log(
      chalk.grey(`   Most Common: ${mostCommonTag ? `#${mostCommonTag}` : 'N/A'}`)
    );
    console.log(chalk.grey(`   Avg Commands/Task: ${(totalCommands / tasks.length).toFixed(1)}`));
    console.log();
  }

  /**
   * Get most common tag
   */
  private static getMostCommonTag(tasks: TaskSession[]): string | null {
    const tagFreq = new Map<string, number>();

    tasks.forEach((task) => {
      task.tags.forEach((tag) => {
        tagFreq.set(tag, (tagFreq.get(tag) || 0) + 1);
      });
    });

    let maxTag: string | null = null;
    let maxFreq = 0;

    tagFreq.forEach((freq: number, tag: string) => {
      if (freq > maxFreq) {
        maxFreq = freq;
        maxTag = tag;
      }
    });

    return maxTag;
  }
}
