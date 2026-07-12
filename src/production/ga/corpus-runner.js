import { runProductionCorpus } from '../release/corpus.js';
import { preflightGaCorpus } from './corpus-preflight.js';

export async function runGaCorpus({ manifestFiles = [], executeCase, generatedAt } = {}) {
  const preflight = await preflightGaCorpus({ manifestFiles });
  if (preflight.status !== 'pass') return preflight;
  if (typeof executeCase !== 'function') throw new Error('controlled GA corpus executor is required');
  return runProductionCorpus({
    manifestFiles,
    executeCase,
    generatedAt: generatedAt ?? new Date().toISOString()
  });
}
