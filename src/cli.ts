#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { initializeI18n, t, setLanguage } from './lib/i18n.js';
import { TermindDatabase } from './db/database.js';
import { CommandPredictor } from './lib/predictor.js';
import { WorkflowLearner } from './lib/learner.js';
import { CommandRecorder } from './lib/recorder.js';
import { SemanticSearch, TaskManager } from './lib/task-manager.js';
import { RecipePanel } from './ui/tui.js';

const program = new Command();
let db: TermindDatabase;

async function main(): Promise<void> {
  // Initialize i18n with default language (can be overridden)
  const language = process.env.TERMIND_LANG || 'en';
  await initializeI18n(language);

  // Initialize database
  db = new TermindDatabase();

  program
    .name('termind')
    .description(t('cli.description'))
    .version('0.1.0');

  // Learn command
  program
    .command('learn')
    .description(t('commands.learn.description'))
    .option('-l, --language <lang>', 'Language (en/es)', 'en')
    .action(async (options) => {
      if (options.language) {
        setLanguage(options.language);
      }

      console.log(chalk.blue('ℹ'), t('messages.learningStarted'));

      const learner = new WorkflowLearner(db);
      const workflows = await learner.learnWorkflows();

      console.log(chalk.green('✓'), `Learned ${workflows.length} workflows`);

      if (workflows.length > 0) {
        console.log(chalk.cyan('\nTop workflows:'));
        workflows.slice(0, 5).forEach((w, i) => {
          console.log(`  ${i + 1}. ${chalk.yellow(w.name)} (${w.frequency}x)`);
        });
      }

      // Show optimization suggestions
      const suggestions = await learner.suggestOptimizations();
      if (suggestions.length > 0) {
        console.log(chalk.cyan('\nOptimization suggestions:'));
        suggestions.forEach((s) => console.log(`  • ${s}`));
      }

      await db.close();
    });

  // Predict command
  program
    .command('predict [context]')
    .description(t('commands.predict.description'))
    .option('-l, --language <lang>', 'Language (en/es)', 'en')
    .action(async (context, options) => {
      if (options.language) {
        setLanguage(options.language);
      }

      const predictor = new CommandPredictor(db);
      const recentCommands = await db.getRecentCommands(10);

      let predictions;
      if (context) {
        predictions = await predictor.predictContextualCommand(context);
      } else {
        predictions = await predictor.predictNextCommand(recentCommands);
      }

      if (predictions.length === 0) {
        console.log(chalk.yellow('⚠'), t('errors.noHistory'));
        await db.close();
        return;
      }

      console.log(chalk.cyan('Predicted commands:'));
      predictions.forEach((p, i) => {
        const confidenceBar = '█'.repeat(Math.round(p.confidence * 10));
        console.log(
          `  ${i + 1}. ${chalk.green(p.command)} ${confidenceBar} ${(p.confidence * 100).toFixed(0)}%`
        );
      });

      await db.close();
    });

  // Macro command
  program
    .command('macro <action> [name]')
    .description(t('commands.macro.description'))
    .option('-l, --language <lang>', 'Language (en/es)', 'en')
    .action(async (action, name, options) => {
      if (options.language) {
        setLanguage(options.language);
      }

      const recorder = new CommandRecorder(db);

      switch (action) {
        case 'record':
          console.log(chalk.blue('ℹ'), t('messages.recordingMacro'));
          recorder.startRecording();
          break;

        case 'list': {
          const macros = await recorder.getMacros();
          if (macros.length === 0) {
            console.log(chalk.yellow('⚠'), 'No macros recorded');
            await db.close();
            return;
          }
          console.log(chalk.cyan('Recorded macros:'));
          macros.forEach((m, i) => {
            console.log(`  ${i + 1}. ${chalk.green(m.name)}`);
          });
          break;
        }

        default:
          console.log(chalk.red('✗'), `Unknown macro action: ${action}`);
      }

      await db.close();
    });

  // Stats command
  program
    .command('stats')
    .description(t('commands.stats.description'))
    .option('-l, --language <lang>', 'Language (en/es)', 'en')
    .action(async (options) => {
      if (options.language) {
        setLanguage(options.language);
      }

      const commands = await db.getCommands(100);
      const patterns = await db.getPatterns(10);

      console.log(chalk.cyan('\n📊 Command Statistics\n'));
      console.log(`Total commands tracked: ${chalk.green(commands.length)}`);
      console.log(`Unique patterns found: ${chalk.green(patterns.length)}`);

      if (patterns.length > 0) {
        console.log(chalk.cyan('\nTop patterns:'));
        patterns.slice(0, 5).forEach((p, i) => {
          console.log(`  ${i + 1}. ${chalk.yellow(p.pattern)} (${p.frequency}x)`);
        });
      }

      await db.close();
    });

  // Suggest command
  program
    .command('suggest')
    .description(t('commands.suggest.description'))
    .option('-l, --language <lang>', 'Language (en/es)', 'en')
    .action(async (options) => {
      if (options.language) {
        setLanguage(options.language);
      }

      console.log(chalk.blue('ℹ'), t('messages.weeklyAnalysis'));

      const learner = new WorkflowLearner(db);
      const suggestions = await learner.suggestOptimizations();

      if (suggestions.length === 0) {
        console.log(chalk.yellow('⚠'), 'No optimization suggestions at this time');
        await db.close();
        return;
      }

      console.log(chalk.cyan('\nOptimization suggestions:'));
      suggestions.forEach((s, i) => {
        console.log(`  ${i + 1}. ${s}`);
      });

      await db.close();
    });

  // Add command (for adding a command to history)
  program
    .command('add <command>')
    .description('Add a command to the history (for testing)')
    .option('-e, --exit <code>', 'Exit code', '0')
    .action(async (command, options) => {
      await db.addCommand({
        command,
        exitCode: parseInt(options.exit),
        timestamp: Date.now(),
      });
      console.log(chalk.green('✓'), 'Command added to history');
      await db.close();
    });

  // Recipe commands
  const recipeCmd = program
    .command('recipe')
    .description('Manage and browse task recipes (semantic command groups)');

  recipeCmd
    .command('list')
    .description('Show recent recipes/tasks')
    .option('-l, --limit <num>', 'Number of recipes to show', '10')
    .action(async (options) => {
      const taskMgr = new TaskManager(db);
      const tasks = await taskMgr.getRecentSessions(parseInt(options.limit));

      RecipePanel.displayRecipeList(tasks);

      await db.close();
    });

  recipeCmd
    .command('search <query>')
    .description('Search recipes by query (e.g., "deploy", "debug staging")')
    .action(async (query) => {
      const search = new SemanticSearch(db);
      const results = await search.searchByQuery(query);

      RecipePanel.displaySearchResults(query, results);

      await db.close();
    });

  recipeCmd
    .command('show <taskId>')
    .description('Show details of a specific recipe')
    .action(async (taskId) => {
      const task = await db.getTaskSession(parseInt(taskId));

      if (!task) {
        console.log(chalk.yellow('⚠'), 'Recipe not found');
        await db.close();
        return;
      }

      RecipePanel.displayTaskCommands(task);

      await db.close();
    });

  recipeCmd
    .command('tags <tag>')
    .description('Find recipes by tag')
    .action(async (tag) => {
      const search = new SemanticSearch(db);
      const results = await search.searchByTags([tag]);

      RecipePanel.displayRecipeList(results);

      await db.close();
    });

  recipeCmd
    .command('stats')
    .description('Show statistics about your recipes')
    .action(async () => {
      const taskMgr = new TaskManager(db);
      const tasks = await taskMgr.getAllSessions();

      RecipePanel.displayStats(tasks);

      const search = new SemanticSearch(db);
      // Show tasks from last 7 days
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const recentTasks = await search.searchByTimeRange(sevenDaysAgo, Date.now());

      console.log(chalk.cyan.bold('📈 Last 7 Days Activity\n'));
      console.log(chalk.grey(`   New Recipes: ${recentTasks.length}`));
      console.log(
        chalk.grey(`   Total Commands: ${recentTasks.reduce((s, t) => s + t.commands.length, 0)}`)
      );
      console.log();

      await db.close();
    });

  await program.parseAsync(process.argv);
}

main().catch((error) => {
  console.error(chalk.red('Error:'), error.message);
  process.exit(1);
});

