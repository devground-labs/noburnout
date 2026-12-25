import { inject } from '@vercel/analytics';

// Self-hosted fonts (latin subset), bundled by Vite so no third-party font requests are made
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/jetbrains-mono/latin-800.css';
import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-800.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';

import { Engine } from './framework/Engine.js';
import { UIManager } from './framework/UIManager.js';
import { showVisitorCount } from './framework/visitors.js';
import { countPlay, fetchPlays } from './framework/plays.js';
import { fetchLive, startPlaying } from './framework/live.js';
import { initLandingMotion } from './framework/landingMotion.js';
import { CyberTanksGame } from './games/cyber-tanks/CyberTanksGame.js';
import { AstroBlasterGame } from './games/astro-blaster/AstroBlasterGame.js';
import { OverdriveGame } from './games/overdrive/OverdriveGame.js';
import { CyberRunnerGame } from './games/cyber-runner/CyberRunnerGame.js';
import { PinballGame } from './games/pinball/PinballGame.js';
import { MazePaintGame } from './games/maze-paint/MazePaintGame.js';
import { PatternRecallGame } from './games/pattern-recall/PatternRecallGame.js';
import { BitMergeGame } from './games/bit-merge/BitMergeGame.js';
import { StackTowerGame } from './games/stack-tower/StackTowerGame.js';
import { BrickBreakerGame } from './games/brick-breaker/BrickBreakerGame.js';
import { SnakeGame } from './games/snake/SnakeGame.js';
import { BugSweeperGame } from './games/bug-sweeper/BugSweeperGame.js';
import { GemSwapGame } from './games/gem-swap/GemSwapGame.js';
import { TypeStormGame } from './games/type-storm/TypeStormGame.js';
import { CodeWordGame } from './games/code-word/CodeWordGame.js';
import { BeatLanesGame } from './games/beat-lanes/BeatLanesGame.js';
import { FirewallGame } from './games/firewall/FirewallGame.js';
import { FourInARowGame } from './games/four-in-a-row/FourInARowGame.js';
import { PocketGolfGame } from './games/pocket-golf/PocketGolfGame.js';


// Vercel Web Analytics: cookieless visitor and page-view counts (only reports on the deployed site)
inject();

// Bootstrap Arcade Framework
window.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('canvas-container');
  const engine = new Engine(container);
  const ui = new UIManager(engine);
  engine.ui = ui;
  engine.onPlay = gameId => {
    countPlay(gameId);
    startPlaying(gameId);
  };
  const showLive = async () => ui.setLive(await fetchLive());
  engine.onLobby = showLive;

  // Register the live game lineup
  // Order here is the order shown on the landing page and in the Switch game modal
  engine.registry.register(AstroBlasterGame);
  engine.registry.register(OverdriveGame);
  engine.registry.register(CyberRunnerGame);
  engine.registry.register(PinballGame);
  engine.registry.register(MazePaintGame);
  engine.registry.register(PatternRecallGame);
  engine.registry.register(BitMergeGame);
  engine.registry.register(StackTowerGame);
  engine.registry.register(CyberTanksGame);
  engine.registry.register(BrickBreakerGame);
  engine.registry.register(PocketGolfGame);
  engine.registry.register(FirewallGame);
  engine.registry.register(GemSwapGame);
  engine.registry.register(SnakeGame);
  engine.registry.register(BeatLanesGame);
  engine.registry.register(FourInARowGame);
  engine.registry.register(BugSweeperGame);
  engine.registry.register(CodeWordGame);
  engine.registry.register(TypeStormGame);

  initLandingMotion();

  // Start with Landing Page and 3D ambient cyber grid lobby
  ui.showLandingPage();

  // Live visitor count (quietly does nothing if the API is unavailable)
  showVisitorCount();

  // Show on each card how many are playing right now
  showLive();

  // Put the most played games next to the featured one
  ui.setPlays(await fetchPlays());
});
