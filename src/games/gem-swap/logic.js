// Gem Swap rules: match-3 on an 8x8 grid, stored row by row.
// A gem is { kind, power }. Power is null, 'row', 'col' or 'bomb'. An empty cell is null.

export const SIZE = 8;
export const KINDS = 6;
export const MOVES = 25;

const inside = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
const gem = kind => ({ kind, power: null });

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

export function adjacent(a, b) {
  const dr = Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE));
  return dr + Math.abs((a % SIZE) - (b % SIZE)) === 1;
}

// Whether a gem of this kind would finish a run with the cells to the left or above
function completesRun(grid, i, kind) {
  const same = j => grid[j]?.kind === kind;
  return (i % SIZE >= 2 && same(i - 1) && same(i - 2)) || (i >= SIZE * 2 && same(i - SIZE) && same(i - SIZE * 2));
}

/** A full board with no matches and at least one move. */
export function createBoard(rng = Math.random) {
  const grid = Array(SIZE * SIZE).fill(null);
  do {
    grid.fill(null);
    for (let i = 0; i < grid.length; i++) {
      grid[i] = gem(pick([...Array(KINDS).keys()].filter(k => !completesRun(grid, i, k)), rng));
    }
  } while (!findMove(grid));
  return grid;
}

function findRuns(grid) {
  const runs = [];
  for (const step of [1, SIZE]) {
    for (let line = 0; line < SIZE; line++) {
      const start = step === 1 ? line * SIZE : line;
      let run = [start];
      for (let k = 1; k <= SIZE; k++) {
        const i = start + k * step;
        if (k < SIZE && grid[i] && grid[i].kind === grid[run[0]]?.kind) {
          run.push(i);
          continue;
        }
        if (run.length >= 3) runs.push({ cells: run, across: step === 1 });
        run = [i];
      }
    }
  }
  return runs;
}

/**
 * Groups of matching gems. Runs that cross count as one group.
 * power is what the group leaves behind, and at is where it goes.
 */
export function findMatches(grid) {
  const groups = [];
  for (const run of findRuns(grid)) {
    const joined = groups.filter(g => run.cells.some(i => g.cells.has(i)));
    const group = { cells: new Set(run.cells), runs: [run] };
    for (const g of joined) {
      g.cells.forEach(i => group.cells.add(i));
      group.runs.push(...g.runs);
      groups.splice(groups.indexOf(g), 1);
    }
    groups.push(group);
  }
  return groups.map(({ cells, runs }) => {
    const longest = runs.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
    const crossing = [...cells].find(i => runs.filter(r => r.cells.includes(i)).length > 1);
    let power = null;
    if (longest.cells.length >= 5 || crossing !== undefined) power = 'bomb';
    else if (longest.cells.length === 4) power = longest.across ? 'row' : 'col';
    return { cells: [...cells], kind: grid[runs[0].cells[0]].kind, power, at: crossing ?? longest.cells[longest.cells.length >> 1] };
  });
}

export function swapCells(grid, a, b) {
  [grid[a], grid[b]] = [grid[b], grid[a]];
}

/** Two power gems can always be swapped: both go off. */
export function isCombo(grid, a, b) {
  return !!(grid[a]?.power && grid[b]?.power);
}

/** Whether swapping two cells is a move on a settled board. */
export function canSwap(grid, a, b) {
  if (!adjacent(a, b)) return false;
  if (isCombo(grid, a, b)) return true;
  swapCells(grid, a, b);
  const ok = findRuns(grid).length > 0;
  swapCells(grid, a, b);
  return ok;
}

/** Any move as [a, b], or null. */
export function findMove(grid) {
  for (let i = 0; i < grid.length; i++) {
    if (i % SIZE < SIZE - 1 && canSwap(grid, i, i + 1)) return [i, i + 1];
    if (i + SIZE < grid.length && canSwap(grid, i, i + SIZE)) return [i, i + SIZE];
  }
  return null;
}

export function blastCells(i, power) {
  const row = Math.floor(i / SIZE);
  const col = i % SIZE;
  if (power === 'row') return Array.from({ length: SIZE }, (_, c) => row * SIZE + c);
  if (power === 'col') return Array.from({ length: SIZE }, (_, r) => r * SIZE + col);
  const out = [];
  for (let r = row - 1; r <= row + 1; r++) for (let c = col - 1; c <= col + 1; c++) if (inside(r, c)) out.push(r * SIZE + c);
  return out;
}

/**
 * Clears all matches, sets off the power gems among them and leaves new power gems.
 * swapped: the two cells of the player's move, so a new power gem appears where they played.
 * Returns null if nothing matches.
 */
export function clearMatches(grid, swapped = [], combo = false) {
  const groups = findMatches(grid);
  if (!groups.length && !combo) return null;
  const cells = new Set(groups.flatMap(g => g.cells));
  if (combo) swapped.forEach(i => cells.add(i));
  const blasts = [];
  // A Set also visits what is added while looping, so power gems set each other off
  for (const i of cells) {
    const power = grid[i]?.power;
    if (!power) continue;
    blasts.push({ i, power });
    blastCells(i, power).forEach(j => grid[j] && cells.add(j));
  }
  const cleared = [...cells].map(i => ({ i, gem: grid[i] }));
  for (const i of cells) grid[i] = null;
  const created = [];
  for (const g of groups) {
    if (!g.power) continue;
    const i = swapped.find(s => g.cells.includes(s)) ?? g.at;
    grid[i] = { kind: g.kind, power: g.power };
    created.push(i);
  }
  return { groups, cleared, created, blasts };
}

/** Points for one step. chain is 1 for the move itself, then 2, 3... for each cascade. */
export function pointsFor({ groups, cleared }, chain) {
  const bonus = groups.reduce((sum, g) => sum + (g.power === 'bomb' ? 50 : g.power ? 20 : 0), 0);
  return (cleared.length * 10 + bonus) * chain;
}

/** Drops gems into the gaps and fills up from the top. Returns a Map of cell to rows fallen. */
export function collapse(grid, rng = Math.random) {
  const drops = new Map();
  for (let c = 0; c < SIZE; c++) {
    let gap = 0;
    for (let r = SIZE - 1; r >= 0; r--) {
      const i = r * SIZE + c;
      if (!grid[i]) {
        gap++;
      } else if (gap) {
        grid[i + gap * SIZE] = grid[i];
        grid[i] = null;
        drops.set(i + gap * SIZE, gap);
      }
    }
    for (let r = 0; r < gap; r++) {
      grid[r * SIZE + c] = gem(Math.floor(rng() * KINDS));
      drops.set(r * SIZE + c, gap);
    }
  }
  return drops;
}

/** Rearranges the gems so that nothing matches and there is a move. */
export function shuffle(grid, rng = Math.random) {
  const gems = [...grid];
  for (let attempt = 0; attempt < 200; attempt++) {
    const bag = [...gems];
    let i = 0;
    for (; i < grid.length; i++) {
      const fits = [...bag.keys()].filter(k => !completesRun(grid, i, bag[k].kind));
      if (!fits.length) break;
      grid[i] = bag.splice(pick(fits, rng), 1)[0];
    }
    if (i === grid.length && findMove(grid)) return;
  }
  // These gems cannot make a playable board, so deal new ones
  createBoard(rng).forEach((g, i) => (grid[i] = g));
}
