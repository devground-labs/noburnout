import { bindGameCards, playLandingIntro } from './landingMotion.js';

/**
 * UIManager - High-tech cyberpunk arcade shell, landing page, and overlay manager.
 */
// Per-game accent colour, one-line pitch and line icon for the landing page cards.
// Without a blurb the card falls back to the game's own description.
const GAME_THEMES = {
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

// Landing page filters, worked out from each game's metadata so new games sort themselves.
const isPuzzle = g => /puzzle|memory/i.test(g.genre);
const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'action', label: 'Action', test: g => !isPuzzle(g) },
  { id: 'puzzle', label: 'Puzzles', test: isPuzzle },
  { id: 'versus', label: '2 players', test: g => /2/.test(g.players) }
];

const VIEWPORT = 'width=device-width, initial-scale=1.0';

export class UIManager {
  constructor(engine) {
    this.engine = engine;
    this.landingPage = document.getElementById('landing-page');
    this.navbar = document.getElementById('arcade-navbar');
    this.hudContainer = document.getElementById('game-hud');
    this.gamesModal = document.getElementById('modal-games');
    this.helpModal = document.getElementById('modal-help');
    this.toastContainer = document.getElementById('toast-container');
    this.fpsEl = document.getElementById('hud-fps');
    this.titleEl = document.getElementById('current-game-title');
    this.badgeEl = document.getElementById('current-game-badge');
    this.soundBtn = document.getElementById('btn-sound-toggle');
    this.landingSoundBtn = document.getElementById('landing-sound-toggle');

    this.selectedModes = {}; // game id -> mode picked on its card (defaults to the first mode)
    this.filter = 'all';
    this.landingScroll = 0;

    this._bindShellEvents();
  }

  _bindShellEvents() {
    // Return to Lobby / Landing Page
    document.getElementById('btn-return-lobby')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.engine.returnToLobby();
    });

    document.getElementById('nav-brand-home')?.addEventListener('click', () => {
      this.engine.returnToLobby();
    });

    // Open Games Modal
    document.getElementById('btn-open-games')?.addEventListener('click', () => {
      this.openGamesModal();
    });

    // Close Games Modal
    document.getElementById('btn-close-games')?.addEventListener('click', () => {
      this.closeGamesModal();
    });

    // Open Help Modal
    document.getElementById('btn-open-help')?.addEventListener('click', () => {
      this.openHelpModal();
    });

    // Close Help Modal
    document.getElementById('btn-close-help')?.addEventListener('click', () => {
      this.closeHelpModal();
    });

    // Sound Toggles
    const toggleSoundHandler = () => {
      const enabled = this.engine.audio.toggleSound();
      this.soundBtn?.classList.toggle('is-muted', !enabled);
      this.landingSoundBtn?.classList.toggle('is-muted', !enabled);
      [this.soundBtn, this.landingSoundBtn].forEach(btn => {
        btn?.setAttribute('aria-label', enabled ? 'Mute sound' : 'Turn sound on');
        btn?.setAttribute('title', enabled ? 'Mute sound' : 'Turn sound on');
      });
      this.toast('AUDIO', enabled ? 'Sound Enabled' : 'Sound Muted', enabled ? '#38bdf8' : '#ef4444');
    };

    this.soundBtn?.addEventListener('click', toggleSoundHandler);
    this.landingSoundBtn?.addEventListener('click', toggleSoundHandler);

    // Fullscreen Toggles
    document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
      this.engine.toggleFullscreen();
    });
    document.getElementById('landing-fullscreen')?.addEventListener('click', () => {
      this.engine.toggleFullscreen();
    });

    // Landing page smooth-scroll links
    document.querySelectorAll('#landing-page [data-scroll]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const target = document.getElementById(el.dataset.scroll);
        if (!target) return;
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
        target.focus({ preventScroll: true }); // keyboard users continue from here
      });
    });

    // Can't decide? Launch a random game
    document.getElementById('lp-surprise')?.addEventListener('click', () => {
      const games = this.engine.registry.getAll();
      this.launchFromLanding(games[Math.floor(Math.random() * games.length)].id);
    });

    this._trackActiveSection();

    // Close modals on escape
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeGamesModal();
        this.closeHelpModal();
      }
    });
  }

  // Highlights the nav link of the section being read
  _trackActiveSection() {
    const links = [...document.querySelectorAll('.lp-links [data-scroll]')];
    const update = () => {
      const line = this.landingPage.getBoundingClientRect().top + this.landingPage.clientHeight * 0.4;
      const atEnd =
        this.landingPage.scrollTop > 0 &&
        this.landingPage.scrollTop + this.landingPage.clientHeight >= this.landingPage.scrollHeight - 4;
      let current = null;
      links.forEach(link => {
        const top = document.getElementById(link.dataset.scroll)?.getBoundingClientRect().top;
        if (top <= line || atEnd) current = link;
      });
      links.forEach(link => {
        if (link === current) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
    };
    this.landingPage?.addEventListener('scroll', update, { passive: true });
  }

  // Pinch zoom is welcome on the landing page, but gets in the way of touch controls in a game.
  _setZoomable(zoomable) {
    document
      .querySelector('meta[name="viewport"]')
      ?.setAttribute('content', zoomable ? VIEWPORT : `${VIEWPORT}, user-scalable=no`);
  }

  launchFromLanding(gameId) {
    const game = this.engine.registry.get(gameId);
    const mode = this.selectedModes[gameId] || game.modes[0];
    this.landingScroll = this.landingPage?.scrollTop || 0;
    document.activeElement?.blur(); // so Space and Enter go to the game, not the hidden button
    this.engine.loadGame(gameId, mode);
    this.toast('LAUNCHING', game.modes.length > 1 ? `${game.name} (${mode})` : game.name, '#10b981');
  }

  showLandingPage() {
    this._setZoomable(true);
    if (this.landingPage) {
      this.landingPage.style.display = 'flex';
      this.landingPage.classList.add('visible');
    }
    if (this.navbar) {
      this.navbar.style.display = 'none';
    }
    if (this.hudContainer) {
      this.hudContainer.innerHTML = '';
    }
    this.renderLandingGames();
    playLandingIntro();
    // Come back to where the player left off, with the keyboard ready to scroll
    this.landingPage?.scrollTo({ top: this.landingScroll, behavior: 'instant' });
    this.landingPage?.focus({ preventScroll: true });
  }

  hideLandingPage() {
    this._setZoomable(false);
    if (this.landingPage) {
      this.landingPage.classList.remove('visible');
      this.landingPage.style.display = 'none';
    }
    if (this.navbar) {
      this.navbar.style.display = 'flex';
    }
  }

  renderLandingGames() {
    const container = document.getElementById('landing-games-grid');
    if (!container) return;

    const games = this.engine.registry.getAll();
    const countEl = document.getElementById('lp-game-count');
    if (countEl) countEl.textContent = games.length;

    container.innerHTML = games.map(g => {
      const currentSelectedMode = this.selectedModes[g.id] || g.modes[0];
      const theme = GAME_THEMES[g.id] || GAME_THEMES.default;

      return `
        <article class="landing-card" data-game="${g.id}" style="--card-glow: ${theme.accent};">
          <div class="card-tilt">
            <div class="card-hero-banner" data-game="${g.id}">
              <div class="card-icon-wrap" aria-hidden="true">${theme.icon}</div>
              <div class="card-badge-row">
                <span class="card-badge">${g.genre}</span>
                <span class="card-badge meta">${g.players}</span>
              </div>
            </div>

            <div class="card-body">
              <h3 class="card-title">${g.name}</h3>
              <p class="card-desc">${theme.blurb || g.description}</p>

              ${g.modes.length > 1 ? `
              <div class="mode-options" id="modes-${g.id}" role="group" aria-label="${g.name} mode">
                ${g.modes.map(mode => `
                  <button type="button" class="mode-chip" data-game="${g.id}" data-mode="${mode}" aria-pressed="${mode === currentSelectedMode}">${mode}</button>
                `).join('')}
              </div>` : ''}

              <button type="button" class="launch-card-btn" data-game="${g.id}" aria-label="Play ${g.name}">
                <span>Play</span>
                <svg class="btn-arrow" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4 10h12m0 0-5-5m5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
            </div>
            <span class="card-sheen" aria-hidden="true"></span>
          </div>
        </article>
      `;
    }).join('');

    bindGameCards(container, games.map(g => g.name));

    this.renderFilters(games);

    // Mode chips
    container.querySelectorAll('.mode-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        this.selectedModes[chip.dataset.game] = chip.dataset.mode;
        chip.parentElement.querySelectorAll('.mode-chip').forEach(c => {
          c.setAttribute('aria-pressed', String(c === chip));
        });
      });
    });

    // Launch from the Play button, or from the card's picture
    container.querySelectorAll('.launch-card-btn, .card-hero-banner').forEach(el => {
      el.addEventListener('click', () => this.launchFromLanding(el.dataset.game));
    });
  }

  renderFilters(games) {
    const bar = document.getElementById('lp-filters');
    if (!bar) return;
    bar.innerHTML = FILTERS.map(f => `
      <button type="button" class="lp-filter" data-filter="${f.id}">${f.label} <span>${games.filter(f.test).length}</span></button>
    `).join('');

    const status = document.getElementById('lp-filter-status');
    const apply = (id, announce) => {
      this.filter = id;
      const filter = FILTERS.find(f => f.id === id);
      const shown = new Set(games.filter(filter.test).map(g => g.id));
      document.querySelectorAll('#landing-games-grid .landing-card').forEach(card => {
        card.hidden = !shown.has(card.dataset.game);
      });
      bar.querySelectorAll('.lp-filter').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.filter === id));
      });
      if (announce && status) status.textContent = `${filter.label}: ${shown.size} shown`;
    };
    bar.querySelectorAll('.lp-filter').forEach(b => {
      b.addEventListener('click', () => apply(b.dataset.filter, true));
    });
    apply(this.filter, false);
  }

  openGamesModal() {
    if (!this.gamesModal) return;
    this.renderGameCards();
    this.gamesModal.classList.add('active');
  }

  closeGamesModal() {
    if (!this.gamesModal) return;
    this.gamesModal.classList.remove('active');
  }

  openHelpModal() {
    if (!this.helpModal) return;
    const game = this.engine.currentGame;
    const guide = game ? game.getControlsGuide() : [
      { label: 'Return to Lobby', keys: '🏠 Lobby Button' },
      { label: 'Switch Games', keys: 'ESC or Games Button' },
      { label: 'Fullscreen', keys: 'F or ⛶ Button' }
    ];
    const container = document.getElementById('help-controls-list');
    if (container) {
      container.innerHTML = guide.map(item => `
        <div class="control-row">
          <span class="control-label">${item.label}</span>
          <span class="control-keys">${item.keys}</span>
        </div>
      `).join('');
    }
    this.helpModal.classList.add('active');
  }

  closeHelpModal() {
    if (!this.helpModal) return;
    this.helpModal.classList.remove('active');
  }

  renderGameCards() {
    const listEl = document.getElementById('games-list-grid');
    if (!listEl) return;

    const games = this.engine.registry.getAll();
    listEl.innerHTML = games.map(g => {
      const isCurrent = this.engine.currentGame?.id === g.id;
      return `
        <div class="game-card ${isCurrent ? 'selected' : ''}" data-id="${g.id}">
          <div class="game-card-header">
            <span class="game-icon">${(GAME_THEMES[g.id] || GAME_THEMES.default).icon}</span>
            <span class="game-badge">${g.badge}</span>
          </div>
          <h3 class="game-card-title">${g.name}</h3>
          <p class="game-card-sub">${g.subtitle}</p>
          <p class="game-card-desc">${g.description}</p>
          <div class="game-card-meta">
            <span>${g.players}</span>
            <span>${g.genre}</span>
          </div>
          <div class="game-card-actions">
            ${g.modes.map(mode => `
              <button class="action-btn launch-mode-btn" data-id="${g.id}" data-mode="${mode}">
                ${mode}
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }).join('');

    // Attach click listeners
    listEl.querySelectorAll('.launch-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const mode = btn.getAttribute('data-mode');
        this.engine.loadGame(id, mode);
        this.closeGamesModal();
        this.toast('LAUNCHING GAME', `${id.toUpperCase()} (${mode})`, '#10b981');
      });
    });
  }

  setGameHUD(html) {
    if (this.hudContainer) {
      this.hudContainer.innerHTML = html;
    }
  }

  updateActiveGameInfo(entry) {
    if (this.titleEl) this.titleEl.textContent = entry.name;
    if (this.badgeEl) this.badgeEl.textContent = entry.badge;

    // Prefill the game (and mode) on the GitHub bug-report form
    const report = document.getElementById('btn-report-issue');
    if (report) {
      const params = new URLSearchParams({ template: 'bug_report.yml', game: entry.name });
      report.href = `https://github.com/devground-labs/noburnout/issues/new?${params}`;
    }
  }

  updateFPS(fps) {
    if (this.fpsEl) this.fpsEl.textContent = `${fps} FPS`;
  }

  toast(title, message, color = '#38bdf8') {
    if (!this.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = 'arcade-toast';
    toast.style.borderColor = color;
    toast.innerHTML = `
      <div style="font-weight: 800; font-size: 0.75rem; letter-spacing: 0.1em; color: ${color};">${title}</div>
      <div style="font-size: 0.85rem; color: #f1f5f9; margin-top: 2px;">${message}</div>
    `;
    this.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-10px)';
      setTimeout(() => toast.remove(), 300);
    }, 2800);
  }
}
