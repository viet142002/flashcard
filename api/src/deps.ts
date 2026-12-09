import { MODEL } from './ai';
import { verifyGoogleIdToken } from './google';
import type { Deps } from './types';

export const realDeps: Deps = {
  verifyGoogle: (idToken, env) => verifyGoogleIdToken(idToken, env),
  runModel: async (env, messages, signal) => {
    // thinking off: 1.8 s and 2.4 neurons per call instead of 6.2 s and 8.4 (spike/phase0/RESULT.md)
    const out = await (env.AI as unknown as { run: (m: string, i: object, o: object) => Promise<any> })
      .run(MODEL, { messages, max_tokens: 1024, chat_template_kwargs: { enable_thinking: false } }, { signal });
    const content = out?.response ?? out?.choices?.[0]?.message?.content ?? '';
    return typeof content === 'string' ? content : JSON.stringify(content);
  },
  now: () => Date.now(),
  uuid: () => crypto.randomUUID(),
};
