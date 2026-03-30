export { TermindDatabase } from './db/database.js';
export { CommandPredictor } from './lib/predictor.js';
export { WorkflowLearner } from './lib/learner.js';
export { CommandRecorder } from './lib/recorder.js';
export { initializeI18n, t, setLanguage, getLanguage } from './lib/i18n.js';
export {
  TagExtractor,
  TaskClusterer,
  type TaskSession,
  type CommandInTask,
  type SemanticTag,
  type TaskCluster,
} from './lib/semantic-memory.js';
export { SemanticSearch, TaskManager } from './lib/task-manager.js';
export { RecipePanel } from './ui/tui.js';

import { TermindDatabase } from './db/database.js';

export function createDatabase(): TermindDatabase {
  return new TermindDatabase();
}
