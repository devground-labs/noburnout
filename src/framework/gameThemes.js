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
  'brick-breaker': {
    accent: '#f97316',
    blurb: 'Bounce the ball, smash every brick and catch the power-ups on the way down.',
    icon: '<svg viewBox="0 0 32 32"><rect x="4" y="5" width="7" height="5" rx="1.5"/><rect x="12.5" y="5" width="7" height="5" rx="1.5"/><rect x="21" y="5" width="7" height="5" rx="1.5"/><rect x="8" y="12" width="7" height="5" rx="1.5"/><circle cx="20" cy="20" r="2"/><path d="M10 27h12"/></svg>'
  },
  'snake': {
    accent: '#84cc16',
    blurb: 'Eat, grow and stay out of your own way. Wrap mode lets you leave through the walls.',
    icon: '<svg viewBox="0 0 32 32"><path d="M6 25h9a4 4 0 0 0 0-8h-3a4 4 0 0 1 0-8h10"/><circle cx="24" cy="9" r="2.6"/><path d="M26.5 25h.01"/></svg>'
  },
  'bug-sweeper': {
    accent: '#64748b',
    blurb: 'Read the numbers, flag the bugs and clear the code without waking one.',
    icon: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="18" rx="6" ry="8"/><path d="M16 11v14M11 6l3 4M21 6l-3 4M4 14l6 2M28 14l-6 2M4 25l6-3M28 25l-6-3"/></svg>'
  },
  'gem-swap': {
    accent: '#d946ef',
    blurb: 'Swap two gems, line up three and set off a chain. Zen mode never runs out of moves.',
    icon: '<svg viewBox="0 0 32 32"><path d="M9 6h14l5 7-12 14L4 13z"/><path d="M4 13h24M12 13l4 14 4-14M12 13l4-7 4 7"/></svg>'
  },
  'type-storm': {
    accent: '#0ea5e9',
    blurb: 'Words are falling on the server. Type them away before they land.',
    icon: '<svg viewBox="0 0 32 32"><rect x="3" y="14" width="26" height="13" rx="3"/><path d="M8 18.5h.01M13 18.5h.01M18 18.5h.01M23 18.5h.01M10 23h12M9 4v5M16 3v6M23 4v5"/></svg>'
  },
  'code-word': {
    accent: '#eab308',
    blurb: 'Five letters, six tries. How many words can you crack in a row?',
    icon: '<svg viewBox="0 0 32 32"><rect x="3" y="11" width="8" height="10" rx="2"/><rect x="12" y="11" width="8" height="10" rx="2"/><rect x="21" y="11" width="8" height="10" rx="2"/><path d="M5.5 18l1.5-4 1.5 4M14.5 16h3M23.5 14.5l3 3M26.5 14.5l-3 3"/></svg>'
  },
  'beat-lanes': {
    accent: '#f43f5e',
    blurb: 'Catch the falling notes and play the tune yourself. Three songs, from chill to rush.',
    icon: '<svg viewBox="0 0 32 32"><path d="M12 23V8l13-3v15"/><circle cx="9" cy="23" r="3"/><circle cx="22" cy="20" r="3"/><path d="M12 12l13-3"/></svg>'
  },
  'firewall': {
    accent: '#10b981',
    blurb: 'Malware is marching on your server. Place towers, upgrade them and hold the line.',
    icon: '<svg viewBox="0 0 32 32"><path d="M16 3l11 4v8c0 7-5 11.5-11 14-6-2.5-11-7-11-14V7z"/><path d="M5.5 13h21M5.5 19.5h20M16 7v6M11 13v6.5M21 13v6.5M16 19.5V25"/></svg>'
  },
  'four-in-a-row': {
    accent: '#2563eb',
    blurb: 'Drop your discs and line up four. Beat the AI, or the person next to you.',
    icon: '<svg viewBox="0 0 32 32"><rect x="4" y="6" width="24" height="20" rx="4"/><circle cx="10.5" cy="12" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="21.5" cy="12" r="2"/><circle cx="10.5" cy="20" r="2"/><circle cx="16" cy="20" r="2"/><circle cx="21.5" cy="20" r="2"/></svg>'
  },
  'pocket-golf': {
    accent: '#22a06b',
    blurb: 'Nine tiny holes with ramps, ponds and moving walls. Pull back, aim, putt.',
    icon: '<svg viewBox="0 0 32 32"><path d="M13 25V4l11 5-11 5"/><path d="M6 25c0-2 4-3 9-3s11 1 11 3-5 3.5-10 3.5S6 27 6 25z"/></svg>'
  },
  default: {
    accent: '#3b82f6',
    icon: '<svg viewBox="0 0 32 32"><rect x="4" y="10" width="24" height="13" rx="6"/><path d="M10 14v5M7.5 16.5h5M21 15.5h.01M24 18.5h.01"/></svg>'
  }
};
