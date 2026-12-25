// Per-game accent colour, one-line pitch and line icon for the landing page and leaderboard cards.
// Without a blurb the card falls back to the game's own description.
export const GAME_THEMES = {
  'cyber-tanks': {
    accent: '#3b82f6',
    blurb: 'Tank duels in a destructible arena. Take on the AI or a friend on the same keyboard.',
    icon: '<svg viewBox="0 0 32 32"><rect x="5" y="17" width="22" height="8" rx="4"/><path d="M10 17v-3h10v3M20 15.5h8"/><circle cx="10" cy="21" r="1"/><circle cx="16" cy="21" r="1"/><circle cx="22" cy="21" r="1"/></svg>'
  },
  'astro-blaster': {
    accent: '#8b5cf6',
    blurb: 'Dodge asteroids, win dogfights, and transform into a jet with homing missiles.',
    icon: '<svg viewBox="0 0 32 32"><path d="M16 3c4 3 6 8 6 13v6h-12v-6c0-5 2-10 6-13z"/><circle cx="16" cy="13" r="2.2"/><path d="M10 19l-4 5 4-1M22 19l4 5-4-1M14 25l2 4 2-4"/></svg>'
  },
  'overdrive': {
    accent: '#ff6b9d',
    blurb: 'Weave through traffic on a toy-track highway, or race seven rivals to the finish.',
    icon: '<svg viewBox="0 0 32 32"><path d="M5 20l2-6c.4-1.2 1.4-2 2.7-2h12.6c1.3 0 2.3.8 2.7 2l2 6v4H5z"/><circle cx="10" cy="24" r="2.2"/><circle cx="22" cy="24" r="2.2"/><path d="M9 17h14"/></svg>'
  },
  'cyber-runner': {
    accent: '#22c55e',
    blurb: 'Jump, double jump and grab gems. Run solo or race a friend head to head.',
    icon: '<svg viewBox="0 0 32 32"><circle cx="19" cy="6" r="2.4"/><path d="M15 12l4-1.5 3 4 4 1M15 12l-3 5 5 3-1 7M17 20l4 2.5 1.5 4.5M12 17l-5 1.5"/></svg>'
  },
  'pinball': {
    accent: '#ef4444',
    blurb: 'Two flippers, bumpers, spinners and drop targets. Zen mode never ends.',
    icon: '<svg viewBox="0 0 32 32"><circle cx="16" cy="9" r="3.2"/><circle cx="9" cy="14" r="2.2"/><circle cx="23" cy="14" r="2.2"/><path d="M6 25l7 2.5M26 25l-7 2.5M5 5v18M27 5v18"/></svg>'
  },
  'maze-paint': {
    accent: '#ff9f1c',
    blurb: 'Paint every box in one unbroken stroke. Fifty mazes, each trickier than the last.',
    icon: '<svg viewBox="0 0 32 32"><rect x="5" y="5" width="9" height="9" rx="2"/><rect x="18" y="5" width="9" height="9" rx="2"/><rect x="5" y="18" width="9" height="9" rx="2"/><path d="M14 9.5h4M9.5 14v4M22.5 14v8M14 22.5h4"/></svg>'
  },
  'pattern-recall': {
    accent: '#14b8a6',
    blurb: 'A pattern lights up, then vanishes. Rebuild it from memory across forty levels.',
    icon: '<svg viewBox="0 0 32 32"><path d="M3 16s5-8 13-8 13 8 13 8-5 8-13 8S3 16 3 16z"/><circle cx="16" cy="16" r="3.5"/></svg>'
  },
  'bit-merge': {
    accent: '#6366f1',
    blurb: 'Slide and merge powers of two until you ship 2048. Works in decimal, hex or binary.',
    icon: '<svg viewBox="0 0 32 32"><rect x="4" y="4" width="11" height="11" rx="3"/><rect x="17" y="17" width="11" height="11" rx="3"/><path d="M17 9.5h6a3 3 0 0 1 3 3V15M15 22.5H9a3 3 0 0 1-3-3V17"/></svg>'
  },
  'stack-tower': {
    accent: '#e2725b',
    blurb: 'Tap to drop each floor. Line them up and climb from morning into the stars.',
    icon: '<svg viewBox="0 0 32 32"><rect x="6" y="22" width="20" height="6" rx="1.5"/><rect x="8" y="15" width="16" height="6" rx="1.5"/><rect x="13" y="8" width="14" height="6" rx="1.5"/><path d="M20 3v5M10 25h.01M16 25h.01M22 25h.01M13 18h.01M19 18h.01"/></svg>'
  },
  default: {
    accent: '#3b82f6',
    icon: '<svg viewBox="0 0 32 32"><rect x="4" y="10" width="24" height="13" rx="6"/><path d="M10 14v5M7.5 16.5h5M21 15.5h.01M24 18.5h.01"/></svg>'
  }
};
