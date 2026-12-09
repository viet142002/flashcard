import { verifyGoogleIdToken } from './google';
import type { Deps } from './types';

export const realDeps: Deps = {
  verifyGoogle: (idToken, env) => verifyGoogleIdToken(idToken, env),
  runModel: async () => { throw new Error('not wired'); }, // replaced in Task 4
  now: () => Date.now(),
  uuid: () => crypto.randomUUID(),
};
