// Bug Sweeper rules: Minesweeper with bugs. Cells are indexed row by row.

export const LEVELS = {
  Easy: { cols: 9, rows: 9, bugs: 10 },
  Medium: { cols: 12, rows: 14, bugs: 28 },
  Hard: { cols: 14, rows: 20, bugs: 55 }
};

export function createBoard({ cols, rows, bugs }) {
  const n = cols * rows;
  return {
    cols,
    rows,
    bugs,
    bug: new Uint8Array(n),
    near: new Uint8Array(n), // bugs touching each cell
    open: new Uint8Array(n),
    flag: new Uint8Array(n),
    opened: 0,
    flags: 0,
    hit: -1, // the bug that ended the round
    state: 'ready' // ready, playing, won, lost
  };
}

export function neighbours({ cols, rows }, i) {
  const x = i % cols;
  const y = Math.floor(i / cols);
  const out = [];
  for (let r = Math.max(0, y - 1); r <= Math.min(rows - 1, y + 1); r++) {
    for (let c = Math.max(0, x - 1); c <= Math.min(cols - 1, x + 1); c++) {
      if (r !== y || c !== x) out.push(r * cols + c);
    }
  }
  return out;
}

export function setBugs(b, cells) {
  b.bug.fill(0);
  b.near.fill(0);
  for (const i of cells) b.bug[i] = 1;
  for (const i of cells) for (const j of neighbours(b, i)) b.near[j]++;
  b.bugs = cells.length;
  b.state = 'playing';
}

/** Puts the bugs anywhere except on or next to the first cell, so the first reveal opens an area. */
export function placeBugs(b, first, rng = Math.random) {
  const safe = new Set([first, ...neighbours(b, first)]);
  const pool = [...b.bug.keys()].filter(i => !safe.has(i));
  for (let k = 0; k < b.bugs; k++) {
    const j = k + Math.floor(rng() * (pool.length - k));
    [pool[k], pool[j]] = [pool[j], pool[k]];
  }
  setBugs(b, pool.slice(0, b.bugs));
}

/** Opens a cell, and the area around it if no bug is near. Returns the cells that opened. */
export function reveal(b, i, rng = Math.random) {
  if (b.state === 'won' || b.state === 'lost' || b.open[i] || b.flag[i]) return [];
  if (b.state === 'ready') placeBugs(b, i, rng);
  if (b.bug[i]) {
    b.state = 'lost';
    b.hit = i;
    return [];
  }
  const cells = [i];
  b.open[i] = 1;
  for (const c of cells) {
    if (b.near[c]) continue;
    for (const j of neighbours(b, c)) {
      if (b.open[j] || b.flag[j]) continue;
      b.open[j] = 1;
      cells.push(j);
    }
  }
  b.opened += cells.length;
  if (b.opened === b.open.length - b.bugs) b.state = 'won';
  return cells;
}

/** Opens everything around an open number once it has that many flags. A wrong flag can lose. */
export function chord(b, i) {
  if (b.state !== 'playing' || !b.open[i] || !b.near[i]) return [];
  const around = neighbours(b, i);
  if (around.filter(j => b.flag[j]).length !== b.near[i]) return [];
  return around.flatMap(j => reveal(b, j));
}

/** Returns whether the flag changed. */
export function toggleFlag(b, i) {
  if (b.state === 'won' || b.state === 'lost' || b.open[i]) return false;
  b.flag[i] ^= 1;
  b.flags += b.flag[i] ? 1 : -1;
  return true;
}

export function formatTime(ms) {
  const s = (Math.floor(ms / 10) / 100) % 60;
  const min = Math.floor(ms / 60000);
  return min ? `${min}:${s.toFixed(2).padStart(5, '0')}` : `${s.toFixed(2)} s`;
}
