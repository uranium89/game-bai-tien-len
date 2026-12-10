# Regression Suite

Every known bug or edge-case fix adds a deterministic reproduction test in `regression/` before the fix is applied.

| Test file | Issue / Invariant |
| --- | --- |
| `regression/tien-len-edge-cases.test.js` | Guards against classic Tiến Lên Miền Nam rule bugs: `2` allowed inside straights/consecutive pairs, `3` pairs beating a pair of `2`s, and opening trick skipping `3♠` when `3♠` is in play |
