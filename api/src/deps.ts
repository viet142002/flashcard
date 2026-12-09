import type { Deps } from './types';

export const realDeps: Deps = {
  verifyGoogle: async () => null, // replaced in Task 2
  runModel: async () => { throw new Error('not wired'); }, // replaced in Task 4
  now: () => Date.now(),
  uuid: () => crypto.randomUUID(),
};
