// A card the learner says they know carries this tag: it syncs like any tag, and the person can remove it anywhere.
export const KNOWN_TAG = 'đã thuộc';
// Tags are stored "a, b"; `c` is the cards table alias. True for cards that are still being learnt.
export const LEARNING_SQL = `instr(',' || replace(c.tags, ', ', ',') || ',', ',${KNOWN_TAG},') = 0`;
