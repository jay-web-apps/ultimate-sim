import { runBatch } from '../core/batch.js';

self.onmessage = (e) => {
  const { cfg, keys, N } = e.data;
  const total = keys.length * N;
  let done = 0;
  for (const key of keys) {
    const c = { ...cfg, defense: { ...cfg.defense, preset: key } };
    const stats = runBatch(c, null, N, 1000, () => {
      done++;
      if (done % 3 === 0) self.postMessage({ type: 'progress', done, total });
    });
    self.postMessage({ type: 'result', key, stats });
  }
  self.postMessage({ type: 'done' });
};
