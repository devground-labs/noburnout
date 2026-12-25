import { GAME_THEMES } from './gameThemes.js';
import { bindGameCards, playLandingIntro } from './landingMotion.js';
import { pickPopular, playsLabel } from './plays.js';
import { liveLabel } from './live.js';

// Filled in by setLive
const livePill = id => `<span class="live-pill" data-live="${id}" hidden></span>`;

/**
 * UIManager - High-tech cyberpunk arcade shell, landing page, and overlay manager.
 */
// Landing page filters, worked out from each game's metadata so new games sort themselves.
const isPuzzle = g => /puzzle|memory/i.test(g.genre);
const isStrategy = g => /strategy|board/i.test(g.genre);
const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'action', label: 'Action', test: g => !isPuzzle(g) && !isStrategy(g) },
  { id: 'puzzle', label: 'Puzzles', test: isPuzzle },
  { id: 'strategy', label: 'Strategy', test: isStrategy },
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
    this.plays = {}; // game id -> times played, once the server has answered
    this.live = {}; // game id -> people playing it now
    this.filter = 'all';
    this.landingScroll = 0;

    this._bindShellEvents();
  }

  _bindShellEvents() {
    // A click leaves the focus on the button, where Enter would press it again instead of playing
    document.getElementById('arcade-navbar')?.addEventListener('click', e => {
      if (e.detail) e.target.closest('button, a')?.blur();
    });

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
      if (e.key !== 'Escape' || !document.querySelector('.modal-overlay.active')) return;
      this.closeGamesModal();
      this.closeHelpModal();
      e.stopImmediatePropagation(); // this Escape was for the dialog, not the game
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
              ${livePill(g.id)}
            </div>

            <div class="card-body">
              <h3 class="card-title">${g.name}</h3>
              <p class="card-desc">${theme.blurb || g.description}</p>

              ${this._playControls(g)}
            </div>
            <span class="card-sheen" aria-hidden="true"></span>
          </div>
        </article>
      `;
    }).join('');

    bindGameCards(container, games.map(g => g.name));

    this.renderFilters(games);
    this._bindPlayControls(container);
    this.renderPopular();
  }

  // The mode chips and Play button of a card
  _playControls(g) {
    const selected = this.selectedModes[g.id] || g.modes[0];
    return `
      ${g.modes.length > 1 ? `
      <div class="mode-options" role="group" aria-label="${g.name} mode">
        ${g.modes.map(mode => `
          <button type="button" class="mode-chip" data-game="${g.id}" data-mode="${mode}" aria-pressed="${mode === selected}">${mode}</button>
        `).join('')}
      </div>` : ''}

      <button type="button" class="launch-card-btn" data-game="${g.id}" aria-label="Play ${g.name}">
        <span>Play</span>
        <svg class="btn-arrow" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4 10h12m0 0-5-5m5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
    `;
  }

  _bindPlayControls(container) {
    container.querySelectorAll('.mode-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const { game, mode } = chip.dataset;
        this.selectedModes[game] = mode;
        // A popular game has two cards on the page: keep them the same
        this.landingPage.querySelectorAll(`.mode-chip[data-game="${game}"]`).forEach(c => {
          c.setAttribute('aria-pressed', String(c.dataset.mode === mode));
        });
      });
    });

    // Launch from the Play button, or from the card's picture
    container.querySelectorAll('.launch-card-btn, .card-hero-banner, .lp-also-btn').forEach(el => {
      el.addEventListener('click', () => this.launchFromLanding(el.dataset.game));
    });
  }

  /** Takes the play counts from the server and shows the most played games. */
  setPlays(plays) {
    this.plays = plays;
    this.renderPopular();
  }

  renderPopular() {
    const container = document.getElementById('lp-popular-grid');
    if (!container) return;
    const { featured, others } = pickPopular(this.engine.registry.getAll(), this.plays);
    const g = featured.game;
    const theme = GAME_THEMES[g.id] || GAME_THEMES.default;
    const plays = playsLabel(featured.plays);

    container.innerHTML = `
      <article class="lp-top-game" style="--card-glow: ${theme.accent};">
        <div class="card-hero-banner" data-game="${g.id}">
          <div class="card-icon-wrap" aria-hidden="true">${theme.icon}</div>
          <span class="lp-top-tag">Top pick</span>
          ${livePill(g.id)}
        </div>
        <div class="card-body">
          <h3 class="card-title">${g.name}</h3>
          <p class="card-desc">${theme.blurb || g.description}</p>
          <div class="lp-top-meta">
            <span class="card-badge">${g.genre}</span>
            <span class="card-badge meta">${g.players}</span>
            ${plays ? `<span class="card-badge">${plays}</span>` : ''}
          </div>
          ${this._playControls(g)}
        </div>
      </article>
      ${others.length ? `
      <div class="lp-also">
        <h3>Most played</h3>
        <ul>
          ${others.map(({ game, plays: n }) => {
            const t = GAME_THEMES[game.id] || GAME_THEMES.default;
            return `
            <li><button type="button" class="lp-also-btn" data-game="${game.id}" style="--card-glow: ${t.accent};" aria-label="Play ${game.name}, ${playsLabel(n)}">
              <span class="lp-also-icon" aria-hidden="true">${t.icon}</span>
              <span class="lp-also-text"><b>${game.name}</b><small>${playsLabel(n)}</small></span>
              ${livePill(game.id)}
              <svg class="btn-arrow" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4 10h12m0 0-5-5m5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button></li>`;
          }).join('')}
        </ul>
      </div>` : ''}
    `;
    this._bindPlayControls(container);
    this._showLive();
  }

  /** Takes how many people are playing each game now, and updates the cards. */
  setLive(live) {
    this.live = live;
    this._showLive();
  }

  _showLive() {
    this.landingPage?.querySelectorAll('.live-pill').forEach(pill => {
      const label = liveLabel(this.live[pill.dataset.live]);
      pill.textContent = label;
      pill.hidden = !label;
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
    this.engine.hold('games');
  }

  closeGamesModal() {
    if (!this.gamesModal?.classList.contains('active')) return;
    this.gamesModal.classList.remove('active');
    this._backToGame('games');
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
    this.engine.hold('help');
  }

  closeHelpModal() {
    if (!this.helpModal?.classList.contains('active')) return;
    this.helpModal.classList.remove('active');
    this._backToGame('help');
  }

  _backToGame(dialog) {
    // So Space and Enter go to the game, which may still be loading, and not to a hidden button
    if (!this.engine.isLobby) document.activeElement?.blur();
    this.engine.release(dialog);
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
