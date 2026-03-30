import { describe, it, expect, beforeEach } from 'vitest';
import { CommandPredictor } from '../src/lib/predictor';
import { WorkflowLearner } from '../src/lib/learner';
import { TermindDatabase } from '../src/db/database';
import {
  TagExtractor,
  TaskClusterer,
  type TaskSession,
} from '../src/lib/semantic-memory';
import { SemanticSearch, TaskManager } from '../src/lib/task-manager';

describe('Termind Core', () => {
  let db: TermindDatabase;

  beforeEach(() => {
    // Create a fresh database instance for each test
    db = new TermindDatabase();
  });

  describe('CommandPredictor', () => {
    it('should return empty predictions when no history exists', async () => {
      const predictor = new CommandPredictor(db);
      const predictions = await predictor.predictNextCommand([]);

      expect(predictions).toEqual([]);
    });

    it('should predict contextual commands', async () => {
      const predictor = new CommandPredictor(db);

      // Add some test commands
      await db.addCommand({
        command: 'git pull',
        exitCode: 0,
        timestamp: Date.now(),
      });

      await db.addCommand({
        command: 'npm outdated',
        exitCode: 0,
        timestamp: Date.now() + 1000,
      });

      // Add pattern
      await db.addPattern({
        pattern: 'git pull',
        frequency: 1,
        lastSeen: Date.now(),
        nextCommands: ['npm outdated'],
      });

      const predictions = await predictor.predictContextualCommand('git pull');
      expect(predictions.length).toBeGreaterThan(0);
      expect(predictions[0].command).toBe('npm outdated');
    });
  });

  describe('WorkflowLearner', () => {
    it('should learn workflows from command history', async () => {
      const learner = new WorkflowLearner(db);

      // Add a sequence of commands multiple times
      const sequence = ['git add .', 'git commit -m "test"', 'git push'];

      for (let i = 0; i < 3; i++) {
        for (const cmd of sequence) {
          await db.addCommand({
            command: cmd,
            exitCode: 0,
            timestamp: Date.now() + i * 1000,
          });
        }
      }

      const workflows = await learner.learnWorkflows();

      // Should identify at least one workflow
      expect(workflows.length).toBeGreaterThan(0);
    });

    it('should suggest optimizations', async () => {
      const learner = new WorkflowLearner(db);

      // Add repeated patterns
      for (let i = 0; i < 5; i++) {
        await db.addCommand({
          command: 'npm run build',
          exitCode: 0,
          timestamp: Date.now() + i * 1000,
        });

        await db.addCommand({
          command: 'npm test',
          exitCode: 0,
          timestamp: Date.now() + i * 1000 + 500,
        });
      }

      await db.addPattern({
        pattern: 'npm run build',
        frequency: 5,
        lastSeen: Date.now(),
        nextCommands: ['npm test'],
      });

      const suggestions = await learner.suggestOptimizations();

      expect(suggestions.length).toBeGreaterThan(0);
    });
  });

  describe('SemanticMemory - TagExtractor', () => {
    it('should extract action tags from commands', () => {
      const buildTags = TagExtractor.extractActionTags('npm run build');
      expect(buildTags).toContain('build');

      const deployTags = TagExtractor.extractActionTags('npm publish');
      expect(deployTags).toContain('deploy');

      const testTags = TagExtractor.extractActionTags('npm test');
      expect(testTags).toContain('test');

      const gitTags = TagExtractor.extractActionTags('git push origin main');
      expect(gitTags).toContain('vcs');
    });

    it('should extract time-based tags', () => {
      const morning = new Date(2024, 0, 1, 8, 0).getTime();
      const eveningTags = TagExtractor.extractTimeTags(morning);
      expect(eveningTags).toContain('morning');

      const midnight = new Date(2024, 0, 1, 23, 0).getTime();
      const nightTags = TagExtractor.extractTimeTags(midnight);
      expect(nightTags).toContain('night');
    });

    it('should generate comprehensive tags', () => {
      const commands = ['git clone repo', 'npm install', 'npm run build'];
      const timestamp = Date.now();
      const tags = TagExtractor.generateTags(commands, timestamp, '/home/user/project');

      expect(tags.length).toBeGreaterThan(0);
      expect(tags.some((t) => t.includes('dir:'))).toBe(true); // Should have directory tag
    });
  });

  describe('SemanticMemory - TaskClusterer', () => {
    it('should calculate similarity between command sequences', () => {
      const seq1 = ['npm install', 'npm run build', 'npm test'];
      const seq2 = ['npm install', 'npm run build', 'npm test'];
      const seq3 = ['python setup.py', 'pytest'];

      const similarity1 = TaskClusterer.calculateSimilarity(seq1, seq2);
      const similarity2 = TaskClusterer.calculateSimilarity(seq1, seq3);

      expect(similarity1).toBe(1); // identical
      expect(similarity2).toBeLessThan(0.5); // very different
    });

    it('should cluster similar tasks', () => {
      const task1: TaskSession = {
        id: 1,
        name: 'Deploy frontend',
        tags: ['deploy', 'frontend'],
        startTime: Date.now(),
        commands: [
          {
            commandId: 1,
            command: 'npm run build',
            timestamp: Date.now(),
            exitCode: 0,
            order: 0,
          },
          {
            commandId: 2,
            command: 'npm publish',
            timestamp: Date.now() + 1000,
            exitCode: 0,
            order: 1,
          },
        ],
      };

      const task2: TaskSession = {
        id: 2,
        name: 'Deploy frontend v2',
        tags: ['deploy', 'frontend'],
        startTime: Date.now() + 10000,
        commands: [
          {
            commandId: 3,
            command: 'npm run build',
            timestamp: Date.now() + 10000,
            exitCode: 0,

            order: 0,
          },
          {
            commandId: 4,
            command: 'npm publish',
            timestamp: Date.now() + 11000,
            exitCode: 0,
            order: 1,
          },
        ],
      };

      const clusters = TaskClusterer.clusterTasks([task1, task2], 0.4);

      expect(clusters.length).toBeGreaterThan(0);
      // Should have clustered the similar tasks
      expect(clusters[0].taskIds).toContain(1);
      expect(clusters[0].taskIds).toContain(2);
    });
  });

  describe('TaskManager', () => {
    it('should create and manage task sessions', async () => {
      const manager = new TaskManager(db);

      manager.startSession('Deploy workflow', 'Frontend deployment', '/home/user/project');
      manager.addCommandToSession(1, 'npm run build', Date.now(), 0);
      manager.addCommandToSession(2, 'npm publish', Date.now() + 1000, 0);

      const session = await manager.endSession('Deploy frontend v1');

      expect(session).toBeDefined();
      expect(session?.name).toBe('Deploy frontend v1');
      expect(session?.commands.length).toBe(2);
      expect(session?.tags.length).toBeGreaterThan(0); // Auto-generated tags
    });

    it('should retrieve recent sessions', async () => {
      const manager = new TaskManager(db);

      // Create a session
      manager.startSession('Test task', 'Test description');
      manager.addCommandToSession(1, 'npm test', Date.now(), 0);
      await manager.endSession();

      const recent = await manager.getRecentSessions(10);
      expect(recent.length).toBeGreaterThan(0);
    });
  });

  describe('SemanticSearch', () => {
    it('should search tasks by query', async () => {
      const manager = new TaskManager(db);
      const search = new SemanticSearch(db);

      // Create a deploy task
      manager.startSession('Deploy to production');
      manager.addCommandToSession(1, 'git push origin main', Date.now(), 0);
      manager.addCommandToSession(2, 'kubectl deploy', Date.now() + 1000, 0);
      await manager.endSession();

      const results = await search.searchByQuery('deploy production');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].tags).toContain('deploy');
    });

    it('should search tasks by tags', async () => {
      const manager = new TaskManager(db);
      const search = new SemanticSearch(db);

      manager.startSession('Build workflow');
      manager.addCommandToSession(1, 'npm run build', Date.now(), 0);
      await manager.endSession();

      const results = await search.searchByTags(['build']);
      expect(results.length).toBeGreaterThan(0);
    });

    it('should search tasks by time range', async () => {
      const manager = new TaskManager(db);
      const search = new SemanticSearch(db);

      manager.startSession('Test');
      manager.addCommandToSession(1, 'npm test', Date.now(), 0);
      await manager.endSession();

      const now = Date.now();
      const oneDayAgo = now - 24 * 60 * 60 * 1000;

      const results = await search.searchByTimeRange(oneDayAgo, now);
      expect(results.length).toBeGreaterThan(0);
    });
  });
});
