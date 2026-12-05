/* Firewall Smash v1 — HTML5 Canvas 2D Game Engine (Gameplay Obi-Wan lane) */
(function (global) {
  'use strict';

  const LEVEL_FILES = [
    'levels/level-01-hello-world.json',
    'levels/level-02-patch-tuesday.json',
    'levels/level-03-spaghetti-stack.json'
  ];

  const FIXED_DT = 1 / 120;
  const MAX_SPARKS = 9;
  const MAX_LIVES = 5;
  const SPARK_RADIUS = 9;
  const PLAYFIELD_W = 1200;
  let PLAYFIELD_H = 600;
  let isPortraitPlayfield = false;
  const CHIP_W = 152;
  const CHIP_H = 30;
  const CHIP_FALL_SPEED = 165;
  const GPU_DURATION = 8;
  const AUTOPILOT_DURATION = 6;
  const CACHE_HIT_DURATION = 10;
  const LEAK_DURATION = 10;

  // DOM References
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const stageWrap = document.getElementById('stage-wrap');

  const elScore = document.getElementById('hud-score');
  const elPbCell = document.getElementById('hud-pb-cell');
  const elPb = document.getElementById('hud-pb');
  const elToBeat = document.getElementById('hud-to-beat');
  const elPbBar = document.getElementById('hud-pb-bar');
  const elCombo = document.getElementById('hud-combo');
  const elLevelNum = document.getElementById('hud-level-num');
  const elLevelName = document.getElementById('hud-level-name');
  const elLives = document.getElementById('hud-lives');
  const elStatusPill = document.getElementById('status-pill');
  const elStatusText = document.getElementById('status-text');
  const btnLaunch = document.getElementById('btn-launch');
  const elLaunchBtnText = document.getElementById('launch-btn-text');
  const elLeaderboard = document.getElementById('leaderboard-list');

  const elPuParallel = document.getElementById('pu-parallel');
  const elPuParallelBadge = document.getElementById('pu-parallel-badge');
  const elPuGpu = document.getElementById('pu-gpu');
  const elPuGpuBadge = document.getElementById('pu-gpu-badge');
  const elPuGpuBar = document.getElementById('pu-gpu-bar');
  const elPuAutopilot = document.getElementById('pu-autopilot');
  const elPuAutopilotBadge = document.getElementById('pu-autopilot-badge');
  const elPuAutopilotBar = document.getElementById('pu-autopilot-bar');
  const elPuCodeReview = document.getElementById('pu-codereview');
  const elPuCodeReviewBadge = document.getElementById('pu-codereview-badge');
  const elPuCacheHit = document.getElementById('pu-cachehit');
  const elPuCacheHitBadge = document.getElementById('pu-cachehit-badge');
  const elPuCacheHitBar = document.getElementById('pu-cachehit-bar');
  const elPuLeak = document.getElementById('pu-leak');
  const elPuLeakBadge = document.getElementById('pu-leak-badge');
  const elPuLeakBar = document.getElementById('pu-leak-bar');

  const btnMute = document.getElementById('btn-mute');
  const elMuteIcon = document.getElementById('mute-icon');
  const btnPause = document.getElementById('btn-pause');
  const elPauseIcon = document.getElementById('pause-icon');
  const elPauseLabel = document.getElementById('pause-label');

  const overlayGameOver = document.getElementById('gameover-overlay');
  const elGoKicker = document.getElementById('go-kicker');
  const elGoTitle = document.getElementById('go-title');
  const elGoScore = document.getElementById('go-score');
  const elGoPb = document.getElementById('go-pb');
  const elGoPbBadge = document.getElementById('go-pb-badge');
  const formInitials = document.getElementById('initials-form');
  const inputInitials = document.getElementById('initials-input');
  const btnRetry = document.getElementById('btn-retry');

  const overlayPause = document.getElementById('pause-overlay');
  const btnResume = document.getElementById('btn-resume');
  const btnRestart = document.getElementById('btn-restart');

  const Storage = global.FirewallStorage;
  const Sound = global.FirewallAudio;
  const otter = new global.OtterController();

  // Loaded data
  let levels = [];
  let powerupTables = null;
  let bgImage = null;
  let bgLoaded = false;

  // Game state
  const state = {
    mode: 'loading', // 'loading' | 'ready' | 'playing' | 'paused' | 'level_clear' | 'gameover'
    score: 0,
    personalBest: Storage.getPersonalBest(),
    beatPbThisRun: false,
    last10kMark: 0,
    chain: 0, // bricks broken since last paddle touch (0..10; displayed as max(1, chain))
    levelIndex: 0, // 0, 1, 2
    displayLevelNum: 1, // 1, 2, 3, 4, ...
    loopCount: 0, // 0 for levels 1-3, 1 for 4-6, etc.
    lives: 3,
    levelLostLife: false,
    levelClearTimer: 0,
    levelClearBonusText: '',
    bannerText: '',
    bannerTimer: 0,
    bannerVisible: false,
    gameOverAt: 0,
    shakeTime: 0,
    shakeMag: 0,
    gpuTimer: 0,
    gpuMaxDuration: GPU_DURATION,
    autopilotTimer: 0,
    codeReviewNet: false,
    cacheHitTimer: 0,
    refactorFlash: null,
    leakTimer: 0,
    leakScale: 1, // shrinks 30% per hit down to 0.50
    savedInitialsThisGameOver: false,

    paddle: {
      x: PLAYFIELD_W / 2,
      y: 512,
      baseWidth: 150,
      width: 150,
      height: 16,
      vx: 0,
      colorTop: '#FFE08A',
      colorBottom: '#F5A623',
      glow: '#FF9AD5'
    },

    bricks: [],
    sparks: [],
    drops: [],
    particles: [],
    popups: []
  };

  // Input state
  const keys = { left: false, right: false };
  let pointerActive = false;
  let pointerTargetX = PLAYFIELD_W / 2;
  let touchDragging = false;
  let touchStartTime = 0;
  let touchMoved = false;

  // FPS tracking
  let fpsFrames = 0;
  let fpsAccum = 0;
  let currentFps = 60;

  function formatNum(n) {
    return Math.floor(n).toLocaleString('en-US');
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  // ---- Asset & Level Loading ----
  async function loadGameData() {
    try {
      const [lvlResults, puRes] = await Promise.all([
        Promise.all(LEVEL_FILES.map((url) => fetch(url).then((r) => r.json()))),
        fetch('levels/powerups.json').then((r) => r.json())
      ]);
      levels = lvlResults;
      powerupTables = puRes.tables || {};
    } catch (err) {
      console.error('Failed to load level JSONs:', err);
      return;
    }

    // Load retina or standard backdrop per Luke's spec (capped at DPR 2)
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bgSrc = dpr > 1.25 ? 'assets/bg-playfield-2400x1200.png' : 'assets/bg-playfield-1200x600.png';
    bgImage = new Image();
    bgImage.onload = () => {
      bgLoaded = true;
    };
    bgImage.src = bgSrc;

    // Configure crisp backing store resolution (max DPR 2)
    resizeCanvasBacking();
    startNewRun();
  }

  let canvasScale = 1;
  let canvasDpr = 1;
  const textSpriteCache = new Map();
  let textSpriteCacheScaleKey = '';
  let brickLayerCanvas = null;
  let brickLayerCtx = null;
  let bricksDirty = true;

  function clearSpriteCache() {
    textSpriteCache.clear();
    bricksDirty = true;
  }

  function ensureBrickLayer() {
    if (!brickLayerCanvas) {
      brickLayerCanvas = document.createElement('canvas');
      brickLayerCtx = brickLayerCanvas.getContext('2d');
    }
    const targetW = Math.round(PLAYFIELD_W * canvasDpr);
    const targetH = Math.round(PLAYFIELD_H * canvasDpr);
    if (brickLayerCanvas.width !== targetW || brickLayerCanvas.height !== targetH) {
      brickLayerCanvas.width = targetW;
      brickLayerCanvas.height = targetH;
      bricksDirty = true;
    }
    if (bricksDirty) {
      brickLayerCtx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
      brickLayerCtx.clearRect(0, 0, PLAYFIELD_W, PLAYFIELD_H);
      for (let i = 0; i < state.bricks.length; i++) {
        drawBrick(state.bricks[i], brickLayerCtx);
      }
      bricksDirty = false;
    }
  }

  function getCachedSprite(key, w, h, drawFn) {
    const cached = textSpriteCache.get(key);
    if (cached) return cached;
    if (textSpriteCache.size >= 96) {
      const oldest = textSpriteCache.keys().next().value;
      textSpriteCache.delete(oldest);
    }
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.ceil(w * canvasDpr));
    off.height = Math.max(1, Math.ceil(h * canvasDpr));
    const octx = off.getContext('2d');
    octx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    drawFn(octx, w, h);
    const entry = { canvas: off, w, h };
    textSpriteCache.set(key, entry);
    return entry;
  }

  function updateCanvasScale() {
    const cssW = canvas.clientWidth || PLAYFIELD_W;
    canvasScale = Math.max(0.22, cssW / PLAYFIELD_W);
    const scaleKey = `${Math.round(canvasScale * 1000)}@${canvasDpr}`;
    if (scaleKey !== textSpriteCacheScaleKey) {
      textSpriteCacheScaleKey = scaleKey;
      clearSpriteCache();
    }
  }

  function canvasFontPx(desktopPx, minCssPx) {
    if (canvasScale >= 0.65) return desktopPx;
    return Math.max(desktopPx, Math.ceil(minCssPx / canvasScale));
  }

  function computePortraitBrickY(rawY) {
    return Math.round(115 + (rawY - 76) * 1.9);
  }

  function computePortraitBrickH(rawH) {
    return Math.round(rawH * 1.85);
  }

  function applyPlayfieldGeometryToState(prevH, prevPortrait) {
    const lvl = getCurrentLevelData();
    const padSpec = (lvl && lvl.paddle) || {};
    if (isPortraitPlayfield) {
      state.paddle.y = Math.round(PLAYFIELD_H - 195);
      state.paddle.baseWidth = Math.round((padSpec.width || 140) * 1.95);
      state.paddle.height = Math.round((padSpec.height || 16) * 1.85);
    } else {
      state.paddle.y = padSpec.y || 512;
      state.paddle.baseWidth = padSpec.width || 140;
      state.paddle.height = padSpec.height || 16;
    }
    state.paddle.width = Math.round(state.paddle.baseWidth * state.leakScale);

    if (prevPortrait !== isPortraitPlayfield && state.bricks.length > 0) {
      for (let i = 0; i < state.bricks.length; i++) {
        const b = state.bricks[i];
        if (typeof b.rawY === 'number' && typeof b.rawH === 'number') {
          b.y = isPortraitPlayfield ? computePortraitBrickY(b.rawY) : b.rawY;
          b.h = isPortraitPlayfield ? computePortraitBrickH(b.rawH) : b.rawH;
        }
      }
      bricksDirty = true;
    }

    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      s.r = isPortraitPlayfield ? Math.round(SPARK_RADIUS * 1.85) : SPARK_RADIUS;
      if (s.attached) {
        s.y = state.paddle.y - state.paddle.height / 2 - s.r - 3;
      } else if (prevH > 0 && prevH !== PLAYFIELD_H) {
        s.y = clamp(s.y * (PLAYFIELD_H / prevH), 44, PLAYFIELD_H - 40);
      }
    }
  }

  function resizeCanvasBacking() {
    const cssW = canvas.clientWidth || PLAYFIELD_W;
    const cssH = canvas.clientHeight || 600;
    const wantPortrait = window.innerWidth <= 720 && cssH > cssW * 0.85;
    // In portrait mode PLAYFIELD_W=1200 is already ~3x wider than CSS width (~368px),
    // so dpr=1 gives crisp supersampled output while avoiding 10M+ pixel backing stores.
    canvasDpr = wantPortrait ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const nextH = wantPortrait ? clamp(Math.round(PLAYFIELD_W * (cssH / cssW)), 1050, 2250) : 600;
    const prevH = PLAYFIELD_H;
    const prevPortrait = isPortraitPlayfield;
    if (nextH !== prevH || wantPortrait !== prevPortrait) {
      PLAYFIELD_H = nextH;
      isPortraitPlayfield = wantPortrait;
      bricksDirty = true;
      clearSpriteCache();
      if (levels.length > 0) {
        applyPlayfieldGeometryToState(prevH, prevPortrait);
      }
    }
    const targetW = Math.round(PLAYFIELD_W * canvasDpr);
    const targetH = Math.round(PLAYFIELD_H * canvasDpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    updateCanvasScale();
  }

  function getCurrentLevelData() {
    return levels[state.levelIndex] || levels[0];
  }

  function getLoopSpeedScale() {
    const lvl = getCurrentLevelData();
    const scalePerLoop = (lvl && lvl.loop && lvl.loop.speedScalePerLoop) || 1.1;
    return Math.pow(scalePerLoop, state.loopCount);
  }

  // ---- Run & Level Setup ----
  function startNewRun() {
    state.score = 0;
    state.personalBest = Storage.getPersonalBest();
    state.beatPbThisRun = false;
    state.last10kMark = 0;
    otter.resetMilestones(0);
    state.chain = 0;
    state.levelIndex = 0;
    state.displayLevelNum = 1;
    state.loopCount = 0;
    state.lives = 3;
    state.savedInitialsThisGameOver = false;

    overlayGameOver.classList.add('hidden');
    overlayPause.classList.add('hidden');

    loadLevel(0);
    updatePauseButtonUi();
    updateHud();
    renderLeaderboard();
  }

  function loadLevel(index) {
    state.levelIndex = index % levels.length;
    const lvl = getCurrentLevelData();

    state.levelLostLife = false;
    state.chain = 0;
    state.gpuTimer = 0;
    state.gpuMaxDuration = (lvl.spark && lvl.spark.fireballDuration) || GPU_DURATION;
    state.autopilotTimer = 0;
    state.codeReviewNet = false;
    state.cacheHitTimer = 0;
    state.refactorFlash = null;
    state.leakTimer = 0;
    state.leakScale = 1;
    state.drops = [];
    state.particles = [];
    state.popups = [];

    // Paddle from level spec (adapted for tall portrait playfield on phones)
    const padSpec = lvl.paddle || {};
    state.paddle.y = isPortraitPlayfield ? Math.round(PLAYFIELD_H - 195) : (padSpec.y || 512);
    state.paddle.baseWidth = isPortraitPlayfield ? Math.round((padSpec.width || 140) * 1.95) : (padSpec.width || 140);
    state.paddle.width = state.paddle.baseWidth;
    state.paddle.height = isPortraitPlayfield ? Math.round((padSpec.height || 16) * 1.85) : (padSpec.height || 16);
    state.paddle.x = PLAYFIELD_W / 2;
    state.paddle.vx = 0;
    state.paddle.colorTop = padSpec.colorTop || '#FFE08A';
    state.paddle.colorBottom = padSpec.colorBottom || '#F5A623';
    state.paddle.glow = padSpec.glow || '#FF9AD5';

    // Bricks from level spec
    const types = lvl.brickTypes || {};
    state.bricks = (lvl.bricks || []).map((b) => {
      const def = types[b.type] || {
        kind: 'bug',
        hits: 1,
        points: 100,
        colors: { top: '#FFC98F', mid: '#F7A85C', bottom: '#E8893A' },
        icon: 'bug',
        drops: 'bug_brick'
      };
      return {
        id: b.id,
        type: b.type,
        kind: def.kind,
        x: b.x,
        y: isPortraitPlayfield ? computePortraitBrickY(b.y) : b.y,
        w: b.w,
        h: isPortraitPlayfield ? computePortraitBrickH(b.h) : b.h,
        rawY: b.y,
        rawH: b.h,
        hits: def.hits,
        maxHits: def.hits,
        points: def.points,
        colors: def.colors,
        crackColor: def.crackColor || '#3F4152',
        textColor: def.textColor || '#DDE1EE',
        drops: def.drops || (def.kind === 'legacy' ? 'legacy_firewall' : 'bug_brick'),
        hitFlash: 0
      };
    });
    bricksDirty = true;

    resetSparkOnPaddle();
    state.mode = 'ready';
    updateStatusPill();
    updateHud();
    updatePowerupPanel();
  }

  function resetSparkOnPaddle() {
    const lvl = getCurrentLevelData();
    const baseSpeed = (lvl.spark && lvl.spark.speed) || 500;
    const speed = baseSpeed * getLoopSpeedScale() * (isPortraitPlayfield ? Math.min(1.55, Math.sqrt(PLAYFIELD_H / 600)) : 1);
    const sparkR = isPortraitPlayfield ? Math.round(SPARK_RADIUS * 1.85) : SPARK_RADIUS;
    state.sparks = [
      {
        x: state.paddle.x,
        y: state.paddle.y - state.paddle.height / 2 - sparkR - 3,
        vx: 0,
        vy: 0,
        speed: speed,
        r: sparkR,
        attached: true,
        fireball: false,
        color: (lvl.spark && lvl.spark.color) || '#8EF4FF',
        trail: []
      }
    ];
    state.chain = 0;
    state.gpuTimer = 0;
    updateHud();
    updatePowerupPanel();
  }

  function launchAttachedSparks() {
    Sound.unlock();
    let launched = false;
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (s.attached) {
        s.attached = false;
        // Slight angle influenced by paddle velocity or small random tilt
        const tilt = clamp(state.paddle.vx / 1400, -0.35, 0.35) + (Math.random() - 0.5) * 0.14;
        const angle = -Math.PI / 2 + tilt;
        s.vx = Math.cos(angle) * s.speed;
        s.vy = Math.sin(angle) * s.speed;
        launched = true;
      }
    }
    if (launched) {
      state.mode = 'playing';
      Sound.playLaunch();
      updateStatusPill();
    }
  }

  // ---- Scoring, Chains, Milestones ----
  function addScore(points, popupX, popupY, showChain) {
    if (points <= 0) return;
    const prevScore = state.score;
    const mult = state.cacheHitTimer > 0 ? 2 : 1;
    const finalPoints = Math.round(points * mult);
    state.score += finalPoints;

    // Floating popup
    if (typeof popupX === 'number' && typeof popupY === 'number') {
      state.popups.push({
        x: popupX,
        y: popupY,
        vy: -48,
        life: 0.95,
        maxLife: 0.95,
        title: showChain && state.chain >= 2 ? `CHAIN ×${state.chain}!` : null,
        pointsText: mult > 1 ? `+${formatNum(finalPoints)} (2×)` : `+${formatNum(finalPoints)}`,
        color: mult > 1 ? '#F7D76E' : '#FFD166',
        big: showChain && state.chain >= 4
      });
    }

    // Check every 10,000-point milestone using Dooku's milestone trigger
    let cheered = otter.onScoreChange(state.score);
    if (cheered) {
      state.last10kMark = Math.floor(state.score / 10000);
      Sound.playCheer();
    }

    // Check Personal Best beat mid-run
    const prevBest = state.personalBest;
    if (prevBest > 0 && !state.beatPbThisRun && state.score > prevBest) {
      state.beatPbThisRun = true;
      state.personalBest = state.score;
      Storage.setPersonalBest(state.score);
      state.bannerText = 'NEW PERSONAL BEST!';
      state.bannerTimer = 2.0;
      elPbCell.classList.remove('pb-flash');
      void elPbCell.offsetWidth;
      elPbCell.classList.add('pb-flash');
      if (!cheered) {
        Sound.playCheer();
      }
    } else if (state.score > state.personalBest) {
      state.personalBest = state.score;
      Storage.setPersonalBest(state.score);
    }

    if (prevScore !== state.score) {
      updateHud();
      renderLeaderboard();
    }
  }

  // ---- Power-ups & Hazards ----
  function maybeSpawnDrop(brick) {
    if (!powerupTables) return;
    const table = powerupTables[brick.drops];
    if (!table || Math.random() > table.dropChance) return;

    // Filter out memory_leak on Level 1 (Hello World teaches bounce cleanly)
    const pool = (table.pool || []).filter((item) => {
      if (state.displayLevelNum === 1 && item.id === 'memory_leak') return false;
      return true;
    });
    if (!pool.length) return;

    const totalWeight = pool.reduce((sum, item) => sum + (item.weight || 0), 0);
    let r = Math.random() * totalWeight;
    let chosen = pool[0];
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight || 0;
      if (r <= 0) {
        chosen = pool[i];
        break;
      }
    }

    const labels = {
      parallel_agents: 'PARALLEL AGENTS ×3',
      gpu_mode: 'GPU MODE',
      autopilot: 'AUTOPILOT 6s',
      code_review: 'CODE REVIEW NET',
      refactor: 'REFACTOR ROW',
      cache_hit: 'CACHE HIT 2×',
      hotfix: 'HOTFIX +1 LIFE',
      memory_leak: 'MEMORY LEAK'
    };

    state.drops.push({
      id: chosen.id,
      kind: chosen.kind,
      label: labels[chosen.id] || chosen.id.toUpperCase(),
      color: chosen.color || '#59D99B',
      x: brick.x + brick.w / 2,
      y: brick.y + brick.h / 2,
      w: CHIP_W,
      h: CHIP_H,
      vy: CHIP_FALL_SPEED
    });
  }

  function pushPowerupPopup(title, pointsText, color) {
    // Keep power-up popups clear above the otter sprite and its +10K! celebration text,
    // and stagger vertically if another popup is already nearby so headings never overlap.
    const x = clamp(state.paddle.x, 150, PLAYFIELD_W - 150);
    const stepY = canvasScale < 0.65 ? Math.max(44, Math.round(canvasFontPx(17, 10) * 2.15)) : 44;
    const horizBand = canvasScale < 0.65 ? 360 : 210;
    let y = otter.state === 'handsUp' ? state.paddle.y - 160 : state.paddle.y - 134;
    for (let guard = 0; guard < 8; guard++) {
      const collides = state.popups.some(
        (pop) => pop.title && Math.abs(pop.x - x) < horizBand && Math.abs(pop.y - y) < stepY - 2
      );
      if (!collides) break;
      y = Math.max(72, y - stepY);
    }
    state.popups.push({
      x,
      y,
      vy: -40,
      life: 0.95,
      maxLife: 0.95,
      title,
      pointsText: pointsText || '',
      color: color || '#FFD166',
      big: false,
      isPowerup: true
    });
  }

  function applyDrop(drop) {
    Sound.playPowerup(drop.id);

    if (drop.id === 'parallel_agents') {
      const existing = state.sparks.slice();
      const added = [];
      for (let i = 0; i < existing.length; i++) {
        const s = existing[i];
        if (s.attached) continue;
        const baseAngle = Math.atan2(s.vy, s.vx);
        const offsets = [-0.28, 0.28];
        for (let k = 0; k < offsets.length; k++) {
          if (state.sparks.length + added.length >= MAX_SPARKS) break;
          const a = baseAngle + offsets[k];
          added.push({
            x: s.x,
            y: s.y,
            vx: Math.cos(a) * s.speed,
            vy: Math.sin(a) * s.speed,
            speed: s.speed,
            r: SPARK_RADIUS,
            attached: false,
            fireball: false,
            color: k === 0 ? '#B79ADE' : '#5DE2B8',
            trail: []
          });
        }
      }
      state.sparks.push(...added);
      spawnBurst(drop.x, drop.y, '#59D99B', 14);
      pushPowerupPopup('PARALLEL AGENTS ×3!', '', '#59D99B');
    } else if (drop.id === 'gpu_mode') {
      state.gpuTimer = state.gpuMaxDuration;
      if (state.sparks.length > 0) {
        // Make one spark (the first non-fireball, or first) a fireball
        const target = state.sparks.find((s) => !s.fireball) || state.sparks[0];
        target.fireball = true;
      }
      spawnBurst(drop.x, drop.y, '#FF9A3D', 18);
      pushPowerupPopup('GPU MODE!', '8s FIREBALL', '#FFD166');
    } else if (drop.id === 'autopilot') {
      state.autopilotTimer = AUTOPILOT_DURATION;
      spawnBurst(drop.x, drop.y, '#7CEBFF', 16);
      pushPowerupPopup('AUTOPILOT!', '6s AUTO-TRACK', '#7CEBFF');
    } else if (drop.id === 'code_review') {
      state.codeReviewNet = true;
      spawnBurst(drop.x, drop.y, '#A69BFF', 16);
      pushPowerupPopup('CODE REVIEW!', 'SAFETY NET READY', '#A69BFF');
    } else if (drop.id === 'refactor') {
      if (state.bricks.length > 0) {
        let maxRowY = -Infinity;
        for (let i = 0; i < state.bricks.length; i++) {
          if (state.bricks[i].y > maxRowY) maxRowY = state.bricks[i].y;
        }
        state.refactorFlash = { y: maxRowY + 14, h: 36, life: 0.45, maxLife: 0.45 };
        for (let bIdx = state.bricks.length - 1; bIdx >= 0; bIdx--) {
          const b = state.bricks[bIdx];
          if (Math.abs(b.y - maxRowY) > 18) continue;
          // Bug Bricks clear immediately; Legacy Firewalls take 1 hit
          const dmg = b.kind === 'legacy' ? 1 : b.hits;
          b.hits -= dmg;
          b.hitFlash = 0.2;
          bricksDirty = true;
          if (b.hits <= 0) {
            state.bricks.splice(bIdx, 1);
            state.chain = Math.min(10, state.chain + 1);
            const pts = b.points * state.chain;
            addScore(pts, b.x + b.w / 2, b.y + b.h / 2, false);
            spawnBurst(b.x + b.w / 2, b.y + b.h / 2, b.kind === 'legacy' ? '#B7BACB' : b.colors.mid, 12);
            maybeSpawnDrop(b);
          } else {
            Sound.playLegacyCrack(b.hits);
            spawnBurst(b.x + b.w / 2, b.y + b.h / 2, '#DDE1EE', 8);
          }
        }
        triggerShake(0.16, 5);
      }
      spawnBurst(drop.x, drop.y, '#FF9FD6', 16);
      pushPowerupPopup('REFACTOR!', 'BOTTOM ROW CLEARED', '#FF9FD6');
    } else if (drop.id === 'cache_hit') {
      state.cacheHitTimer = CACHE_HIT_DURATION;
      spawnBurst(drop.x, drop.y, '#F7D76E', 16);
      pushPowerupPopup('CACHE HIT!', '2× POINTS · 10s', '#F7D76E');
    } else if (drop.id === 'hotfix') {
      if (state.lives < MAX_LIVES) {
        state.lives += 1;
        pushPowerupPopup('HOTFIX!', '+1 LIFE', '#9BE8DC');
      } else {
        addScore(500, state.paddle.x, state.paddle.y - 104, false);
        pushPowerupPopup('HOTFIX!', 'MAX LIVES · +500', '#9BE8DC');
      }
      spawnBurst(drop.x, drop.y, '#9BE8DC', 14);
    } else if (drop.id === 'memory_leak') {
      state.leakScale = Math.max(0.5, state.leakScale * 0.7);
      state.leakTimer = LEAK_DURATION;
      state.paddle.width = Math.round(state.paddle.baseWidth * state.leakScale);
      otter.triggerFlinch();
      triggerShake(0.22, 6);
      spawnBurst(drop.x, drop.y, '#FF7A93', 14);
      pushPowerupPopup('MEMORY LEAK!', 'PADDLE SHRUNK', '#FF7A93');
    }

    updateHud();
    updatePowerupPanel();
  }

  // ---- Particles & Screen Shake ----
  function spawnBurst(x, y, color, count) {
    const n = count || 12;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 210;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
        size: 2.5 + Math.random() * 3.5,
        color
      });
    }
  }

  function triggerShake(duration, magnitude) {
    state.shakeTime = Math.max(state.shakeTime, duration);
    state.shakeMag = Math.max(state.shakeMag, magnitude);
  }

  // ---- Fixed-Timestep Physics ----
  function stepPhysics(dt) {
    // Update timers & visual effects
    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
      if (state.shakeTime === 0) state.shakeMag = 0;
    }
    if (state.bannerTimer > 0 && state.bannerVisible) {
      state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    }
    if (state.refactorFlash) {
      state.refactorFlash.life -= dt;
      if (state.refactorFlash.life <= 0) state.refactorFlash = null;
    }

    // Otter always updates (typing idle never stops while running!)
    const isActive = state.mode === 'playing' || state.mode === 'ready' || state.mode === 'level_clear';
    if (isActive) {
      let worried = false;
      if (state.mode === 'playing') {
        for (let i = 0; i < state.sparks.length; i++) {
          const s = state.sparks[i];
          if (!s.attached && s.vy > 0 && s.y > 410 && Math.abs(s.x - state.paddle.x) > state.paddle.width * 0.55) {
            worried = true;
            break;
          }
        }
      }
      otter.setWorried(worried);
      otter.update(dt, state.mode === 'playing');
    }

    // Update particles & popups even during level clear
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 380 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }
    for (let i = 0; i < state.bricks.length; i++) {
      if (state.bricks[i].hitFlash > 0) {
        state.bricks[i].hitFlash = Math.max(0, state.bricks[i].hitFlash - dt);
        bricksDirty = true;
      }
    }

    // Level Clear transition timer
    if (state.mode === 'level_clear') {
      state.levelClearTimer -= dt;
      if (state.levelClearTimer <= 0) {
        state.displayLevelNum += 1;
        const nextIdx = (state.levelIndex + 1) % levels.length;
        if (nextIdx === 0) {
          state.loopCount += 1;
        }
        loadLevel(nextIdx);
      }
      return;
    }

    if (state.mode !== 'ready' && state.mode !== 'playing') return;

    // Paddle movement: smooth keyboard acceleration ramp OR direct pointer/touch
    const pad = state.paddle;
    const minX = 32 + pad.width / 2;
    const maxX = PLAYFIELD_W - 32 - pad.width / 2;
    const maxSpeed = 860;
    const accel = 5800;
    const decel = 6400;

    if (state.autopilotTimer > 0 && state.mode === 'playing' && !keys.left && !keys.right) {
      // Autopilot tracks the lowest active spark (largest y) while otter keeps typing
      let targetSpark = null;
      for (let i = 0; i < state.sparks.length; i++) {
        const s = state.sparks[i];
        if (s.attached) continue;
        if (!targetSpark || s.y > targetSpark.y) {
          targetSpark = s;
        }
      }
      if (targetSpark) {
        const target = clamp(targetSpark.x, minX, maxX);
        const prevX = pad.x;
        pad.x += (target - pad.x) * Math.min(1, dt * 16);
        pad.vx = (pad.x - prevX) / dt;
      }
    } else if (keys.left && !keys.right) {
      pointerActive = false;
      pad.vx = Math.max(-maxSpeed, pad.vx - accel * dt);
      pad.x += pad.vx * dt;
    } else if (keys.right && !keys.left) {
      pointerActive = false;
      pad.vx = Math.min(maxSpeed, pad.vx + accel * dt);
      pad.x += pad.vx * dt;
    } else if (pointerActive) {
      const target = clamp(pointerTargetX, minX, maxX);
      const prevX = pad.x;
      pad.x += (target - pad.x) * Math.min(1, dt * 36);
      pad.vx = (pad.x - prevX) / dt;
    } else {
      if (Math.abs(pad.vx) <= decel * dt) {
        pad.vx = 0;
      } else {
        pad.vx -= Math.sign(pad.vx) * decel * dt;
      }
      pad.x += pad.vx * dt;
    }
    pad.x = clamp(pad.x, minX, maxX);

    // Keep attached sparks riding on the paddle
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (s.attached) {
        s.x = pad.x;
        s.y = pad.y - pad.height / 2 - s.r - 3;
      }
    }

    if (state.mode !== 'playing') return;

    // Update falling power-up/hazard chips
    for (let i = state.drops.length - 1; i >= 0; i--) {
      const d = state.drops[i];
      d.y += d.vy * dt;

      // Catch with paddle
      const padLeft = pad.x - pad.width / 2;
      const padRight = pad.x + pad.width / 2;
      const padTop = pad.y - pad.height / 2 - 14;
      const padBot = pad.y + pad.height / 2 + 6;
      if (d.x + d.w / 2 >= padLeft && d.x - d.w / 2 <= padRight && d.y + d.h / 2 >= padTop && d.y - d.h / 2 <= padBot) {
        applyDrop(d);
        state.drops.splice(i, 1);
        continue;
      }

      const maxDropY = isPortraitPlayfield
        ? Math.min(PLAYFIELD_H + 20, pad.y + pad.height / 2 + 24)
        : (PLAYFIELD_H + 20);
      if (d.y - d.h / 2 > maxDropY) {
        state.drops.splice(i, 1);
      }
    }

    // Update sparks
    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const s = state.sparks[i];
      if (s.attached) continue;

      s.x += s.vx * dt;
      s.y += s.vy * dt;

      // Record comet trail
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > (s.fireball ? 18 : 13)) {
        s.trail.shift();
      }

      // Wall collisions (keep inside playfield walls)
      const wallL = 16;
      const wallR = PLAYFIELD_W - 16;
      const wallT = 16;
      if (s.x - s.r < wallL) {
        s.x = wallL + s.r;
        s.vx = Math.abs(s.vx);
        Sound.playWallHit();
      } else if (s.x + s.r > wallR) {
        s.x = wallR - s.r;
        s.vx = -Math.abs(s.vx);
        Sound.playWallHit();
      }
      if (s.y - s.r < wallT) {
        s.y = wallT + s.r;
        s.vy = Math.abs(s.vy);
        Sound.playWallHit();
      }

      // Paddle collision (only when moving downward)
      const padTop = pad.y - pad.height / 2;
      const padBot = pad.y + pad.height / 2;
      const padLeft = pad.x - pad.width / 2;
      const padRight = pad.x + pad.width / 2;

      if (s.vy > 0 && s.y + s.r >= padTop && s.y - s.r <= padBot && s.x + s.r >= padLeft && s.x - s.r <= padRight) {
        const hitNorm = clamp((s.x - pad.x) / (pad.width / 2), -1, 1);
        // Angle-by-hit-position: edges = steep (±64 deg from vertical), center = straighter up
        const maxAngle = (64 * Math.PI) / 180;
        const bounceAngle = -Math.PI / 2 + hitNorm * maxAngle;
        s.vx = Math.cos(bounceAngle) * s.speed;
        s.vy = Math.sin(bounceAngle) * s.speed;
        s.y = padTop - s.r - 1;

        // Paddle touch resets chain to ×1
        state.chain = 0;
        Sound.playPaddleHit();
        spawnBurst(s.x, padTop, '#FFE08A', 6);
        updateHud();
      }

      // Brick collisions
      for (let bIdx = state.bricks.length - 1; bIdx >= 0; bIdx--) {
        const b = state.bricks[bIdx];
        const closestX = clamp(s.x, b.x, b.x + b.w);
        const closestY = clamp(s.y, b.y, b.y + b.h);
        const dx = s.x - closestX;
        const dy = s.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq <= s.r * s.r) {
          const isFireball = s.fireball;

          // Bounce unless GPU Mode fireball pierces through a Bug Brick
          if (!isFireball) {
            const overlapL = s.x + s.r - b.x;
            const overlapR = b.x + b.w - (s.x - s.r);
            const overlapT = s.y + s.r - b.y;
            const overlapB = b.y + b.h - (s.y - s.r);
            const minXOverlap = Math.min(overlapL, overlapR);
            const minYOverlap = Math.min(overlapT, overlapB);

            if (minXOverlap < minYOverlap) {
              s.vx = overlapL < overlapR ? -Math.abs(s.vx) : Math.abs(s.vx);
              s.x += overlapL < overlapR ? -minXOverlap : minXOverlap;
            } else {
              s.vy = overlapT < overlapB ? -Math.abs(s.vy) : Math.abs(s.vy);
              s.y += overlapT < overlapB ? -minYOverlap : minYOverlap;
            }
            // Prevent nearly-horizontal infinite loops
            if (Math.abs(s.vy) < s.speed * 0.22) {
              s.vy = (s.vy >= 0 ? 1 : -1) * s.speed * 0.22;
              const len = Math.hypot(s.vx, s.vy);
              s.vx = (s.vx / len) * s.speed;
              s.vy = (s.vy / len) * s.speed;
            }
          }

          // Damage brick (GPU Mode fireball breaks Legacy Firewalls in 1 hit!)
          const dmg = isFireball ? b.hits : 1;
          b.hits -= dmg;
          b.hitFlash = 0.14;
          bricksDirty = true;

          if (b.hits <= 0) {
            state.bricks.splice(bIdx, 1);
            state.chain = Math.min(10, state.chain + 1);
            const pts = b.points * state.chain;
            addScore(pts, b.x + b.w / 2, b.y + b.h / 2, true);

            if (b.kind === 'legacy') {
              Sound.playLegacyBreak(state.chain);
              triggerShake(0.18, 6.5);
              spawnBurst(b.x + b.w / 2, b.y + b.h / 2, '#B7BACB', 18);
            } else {
              Sound.playBrickPop(state.chain);
              if (state.chain >= 4) {
                triggerShake(0.12, Math.min(7, 2.5 + state.chain * 0.5));
              }
              spawnBurst(b.x + b.w / 2, b.y + b.h / 2, b.colors.mid, 12);
            }

            // Combo pop animation
            elCombo.classList.remove('combo-pop');
            void elCombo.offsetWidth;
            elCombo.classList.add('combo-pop');

            maybeSpawnDrop(b);
          } else {
            // Legacy Firewall cracked
            Sound.playLegacyCrack(b.hits);
            triggerShake(0.08, 3);
            spawnBurst(closestX, closestY, '#DDE1EE', 7);
          }

          // Only hit one brick per step for normal ball; fireball can pierce multiple
          if (!isFireball) break;
        }
      }

      // Code Review safety net saves 1 missed spark under the paddle
      if (state.codeReviewNet && s.vy > 0 && s.y + s.r >= PLAYFIELD_H - 18) {
        s.y = PLAYFIELD_H - 18 - s.r - 1;
        s.vy = -Math.max(Math.abs(s.vy), s.speed * 0.35);
        const len = Math.hypot(s.vx, s.vy);
        s.vx = (s.vx / len) * s.speed;
        s.vy = (s.vy / len) * s.speed;
        state.codeReviewNet = false;
        Sound.playPaddleHit();
        spawnBurst(s.x, PLAYFIELD_H - 18, '#A69BFF', 16);
        pushPowerupPopup('CODE REVIEW SAVED!', '1 MISS BLOCKED', '#A69BFF');
        updatePowerupPanel();
      }

      // Check spark fell past bottom
      if (s.y - s.r > PLAYFIELD_H + 14) {
        state.sparks.splice(i, 1);
      }
    }

    // Update Parallel Agents panel badge if spark count changed
    updatePowerupPanel();

    // Check level clear
    if (state.bricks.length === 0) {
      onLevelClear();
      return;
    }

    // Check life lost (only when ALL sparks are gone)
    if (state.sparks.length === 0) {
      onLifeLost();
    }
  }

  function onLevelClear() {
    state.mode = 'level_clear';
    state.levelClearTimer = 2.0;
    state.drops.length = 0;
    state.popups.length = 0;

    const lvlBonus = 1000 * state.displayLevelNum + 500 * state.lives;
    const noMissBonus = state.levelLostLife ? 0 : 2000;
    const totalBonus = lvlBonus + noMissBonus;

    state.levelClearBonusText = noMissBonus > 0
      ? `CLEAR +${formatNum(lvlBonus)} · NO-MISS +${formatNum(noMissBonus)}`
      : `CLEAR BONUS +${formatNum(lvlBonus)}`;

    addScore(totalBonus, PLAYFIELD_W / 2, PLAYFIELD_H / 2 - 20, false);
    Sound.playCheer();
    triggerShake(0.2, 5);
    updateStatusPill();
  }

  function onLifeLost() {
    state.lives -= 1;
    state.levelLostLife = true;
    state.chain = 0;
    state.gpuTimer = 0;
    triggerShake(0.28, 8);
    updateHud();

    if (state.lives <= 0) {
      onGameOver();
    } else {
      Sound.playLifeLost();
      resetSparkOnPaddle();
      state.mode = 'ready';
      updateStatusPill();
    }
  }

  function onGameOver() {
    state.mode = 'gameover';
    state.gameOverAt = performance.now();
    Sound.playGameOver();
    updateStatusPill();

    const finalScore = state.score;
    const pb = Storage.setPersonalBest(finalScore);
    state.personalBest = pb;

    elGoScore.textContent = formatNum(finalScore);
    elGoPb.textContent = formatNum(pb);

    if (state.beatPbThisRun || (finalScore > 0 && finalScore >= pb)) {
      elGoKicker.textContent = 'NEW HIGH SCORE';
      elGoTitle.textContent = 'OTTER LEGEND!';
      elGoPbBadge.classList.remove('hidden');
    } else {
      elGoKicker.textContent = 'RUN COMPLETE';
      elGoTitle.textContent = 'FIREWALL HELD';
      elGoPbBadge.classList.add('hidden');
    }

    if (Storage.qualifiesForDailyBoard(finalScore)) {
      formInitials.classList.remove('hidden');
      inputInitials.value = '';
      inputInitials.placeholder = Storage.getLastInitials();
    } else {
      formInitials.classList.add('hidden');
    }

    overlayGameOver.classList.remove('hidden');
    updateHud();
    renderLeaderboard();
  }

  // ---- Rendering ----
  function rectsOverlap(a, b) {
    return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
  }

  function resolveRect(cx, cy, w, h, obstacles, minY, maxY, allowFallback) {
    const padX = 16;
    const minX = w / 2 + padX;
    const maxX = PLAYFIELD_W - w / 2 - padX;
    const loY = minY + h / 2;
    const hiY = maxY - h / 2;
    if (loY > hiY) return allowFallback === false ? null : { x: clamp(cx, minX, maxX), y: loY };
    const baseX = clamp(cx, minX, maxX);
    const baseY = clamp(cy, loY, hiY);
    const fits = (x, y) => {
      const r = { x1: x - w / 2 - 4, y1: y - h / 2 - 4, x2: x + w / 2 + 4, y2: y + h / 2 + 4 };
      for (let i = 0; i < obstacles.length; i++) {
        if (rectsOverlap(r, obstacles[i])) return false;
      }
      return true;
    };
    if (fits(baseX, baseY)) return { x: baseX, y: baseY };

    const stepY = Math.max(18, Math.round(h * 0.4));
    const dxCandidates = [0, -90, 90, -180, 180, -270, 270, -360, 360, -450, 450, -540, 540];
    let best = null;
    let bestDist = Infinity;
    for (let dyStep = 0; dyStep <= 14; dyStep++) {
      const dyList = dyStep === 0 ? [0] : [dyStep * stepY, -dyStep * stepY];
      for (let d = 0; d < dyList.length; d++) {
        const ty = clamp(baseY + dyList[d], loY, hiY);
        for (let k = 0; k < dxCandidates.length; k++) {
          const tx = clamp(baseX + dxCandidates[k], minX, maxX);
          if (fits(tx, ty)) {
            const dist = Math.hypot(tx - baseX, (ty - baseY) * 1.1);
            if (dist < bestDist) {
              bestDist = dist;
              best = { x: tx, y: ty };
            }
          }
        }
      }
      if (best) return best;
    }
    return allowFallback === false ? null : { x: baseX, y: baseY };
  }

  function render() {
    ctx.save();

    // Screen shake offset
    if (state.shakeTime > 0 && state.shakeMag > 0) {
      const sx = (Math.random() - 0.5) * 2 * state.shakeMag;
      const sy = (Math.random() - 0.5) * 2 * state.shakeMag;
      ctx.translate(sx, sy);
    }

    // 1. Backdrop (Luke's approved PNG with plum gradient, grid, vignette baked in)
    if (bgLoaded && bgImage) {
      if (isPortraitPlayfield && bgImage.width && bgImage.height) {
        const scale = Math.max(PLAYFIELD_W / bgImage.width, PLAYFIELD_H / bgImage.height);
        const dw = bgImage.width * scale;
        const dh = bgImage.height * scale;
        ctx.drawImage(bgImage, (PLAYFIELD_W - dw) / 2, (PLAYFIELD_H - dh) / 2, dw, dh);
      } else {
        ctx.drawImage(bgImage, 0, 0, PLAYFIELD_W, PLAYFIELD_H);
      }
    } else {
      ctx.fillStyle = '#1E1622';
      ctx.fillRect(0, 0, PLAYFIELD_W, PLAYFIELD_H);
    }

    // 2. Playfield header & legend (matches mockup's "THE FIREWALL" + legend)
    drawPlayfieldChrome();

    // 3. Ambient lighting glows (spark glow & paddle glow per Luke's lighting hints)
    drawLightingGlows();

    // 4. Bricks (cached offscreen layer — redrawn only when bricks change)
    ensureBrickLayer();
    ctx.drawImage(brickLayerCanvas, 0, 0, PLAYFIELD_W, PLAYFIELD_H);

    // 5. Falling power-up / hazard chips
    const mobileLayout = canvasScale < 0.65;
    let brickFloorY = 58;
    for (let i = 0; i < state.bricks.length; i++) {
      const bot = state.bricks[i].y + state.bricks[i].h;
      if (bot > brickFloorY) brickFloorY = bot;
    }
    let openMinY = 58;
    if (mobileLayout) {
      openMinY = Math.max(58, Math.round(canvasFontPx(11, 9) * 1.5 + 14));
      if (state.bricks.length > 0 && brickFloorY + 8 > openMinY) {
        openMinY = brickFloorY + 8;
      }
      openMinY = Math.min(PLAYFIELD_H - 120, openMinY);
    }

    // Compute active otter, milestone, banner, safety-net, and prompt rects up front so nothing overlaps
    const otterScale = isPortraitPlayfield ? 2.1 : 1;
    const otterTopY = state.paddle.y - Math.round((otter.state === 'handsUp' ? 148 : 112) * otterScale);
    const otterRect = {
      x1: state.paddle.x - Math.round(52 * otterScale),
      y1: state.paddle.y - Math.round(108 * otterScale),
      x2: state.paddle.x + Math.round(52 * otterScale),
      y2: state.paddle.y + Math.round(24 * otterScale)
    };
    const netMaxY = state.codeReviewNet
      ? PLAYFIELD_H - (mobileLayout ? Math.max(46, Math.ceil(canvasFontPx(10, 9) * 1.55 + 22)) : 38)
      : PLAYFIELD_H - 18;
    const milestonePx = mobileLayout ? canvasFontPx(18, 9.5) : 18;
    let milestoneMinY = state.bricks.length > 0 ? brickFloorY + 12 : (mobileLayout ? openMinY : 58);
    if (state.mode === 'level_clear') {
      milestoneMinY = Math.max(milestoneMinY, 348);
    }
    const milestoneRect = otter.getMilestoneRect(
      state.paddle.x,
      state.paddle.y - state.paddle.height / 2,
      milestonePx,
      milestoneMinY,
      otterScale
    );

    let pbBannerRect = null;
    if (state.bannerTimer > 0 && state.bannerText && state.mode !== 'level_clear' && !(mobileLayout && state.drops.length >= 5)) {
      const banPx = canvasFontPx(15, 10);
      const pillH = mobileLayout ? Math.max(38, Math.ceil(banPx * 1.75)) : 38;
      ctx.save();
      ctx.font = `900 italic ${banPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const pillW = mobileLayout
        ? Math.min(PLAYFIELD_W - 36, Math.max(300, Math.ceil(ctx.measureText(state.bannerText).width + banPx * 1.15)))
        : 300;
      ctx.restore();
      const minBanY = state.bricks.length > 0 ? brickFloorY + 14 : (mobileLayout ? openMinY : 58);
      const banObstacles = [otterRect];
      if (milestoneRect) banObstacles.push(milestoneRect);
      const banPos = resolveRect(
        PLAYFIELD_W / 2,
        minBanY + pillH / 2,
        pillW,
        pillH,
        banObstacles,
        minBanY,
        netMaxY,
        false
      );
      if (banPos) {
        pbBannerRect = {
          x1: banPos.x - pillW / 2 - 8,
          y1: banPos.y - pillH / 2 - 6,
          x2: banPos.x + pillW / 2 + 8,
          y2: banPos.y + pillH / 2 + 6,
          x: banPos.x,
          y: banPos.y - pillH / 2,
          w: pillW,
          h: pillH
        };
      }
    }

    state.bannerVisible = Boolean(pbBannerRect);

    let launchPromptRect = null;
    if (state.mode === 'ready') {
      const isTouchLayout = window.innerWidth <= 720 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const promptPx = mobileLayout ? canvasFontPx(20, 10.5) : 20;
      const pillW = mobileLayout ? Math.min(PLAYFIELD_W - 28, Math.max(520, Math.ceil(30 * promptPx * 0.66 + promptPx * 1.4))) : (isTouchLayout ? 520 : 480);
      const pillH = mobileLayout ? Math.max(44, Math.ceil(promptPx * 1.55)) : (isTouchLayout ? 42 : 40);
      const pillY = isPortraitPlayfield
        ? PLAYFIELD_H - pillH - 36
        : (mobileLayout ? Math.min(PLAYFIELD_H - pillH - 6, 536) : 544);
      launchPromptRect = {
        x1: PLAYFIELD_W / 2 - pillW / 2 - 12,
        y1: pillY - 8,
        x2: PLAYFIELD_W / 2 + pillW / 2 + 12,
        y2: pillY + pillH + 8
      };
    }

    // 5b. Refactor sweep beam + Code Review safety net
    if (state.refactorFlash) {
      const rf = state.refactorFlash;
      const a = clamp(rf.life / rf.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = a * 0.7;
      const rGrad = ctx.createLinearGradient(0, rf.y - rf.h / 2, 0, rf.y + rf.h / 2);
      rGrad.addColorStop(0, 'rgba(255, 159, 214, 0)');
      rGrad.addColorStop(0.5, 'rgba(255, 159, 214, 0.95)');
      rGrad.addColorStop(1, 'rgba(255, 159, 214, 0)');
      ctx.fillStyle = rGrad;
      ctx.fillRect(16, rf.y - rf.h / 2, PLAYFIELD_W - 32, rf.h);
      ctx.restore();
    }

    if (state.codeReviewNet) {
      ctx.save();
      const netY = PLAYFIELD_H - 18;
      ctx.strokeStyle = '#A69BFF';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 8]);
      ctx.shadowColor = '#A69BFF';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(20, netY);
      ctx.lineTo(PLAYFIELD_W - 20, netY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      const netPx = canvasFontPx(10, 9);
      const netSprite = getCachedSprite(`net|${netPx}`, 460, Math.ceil(netPx * 1.5), (octx, w, h) => {
        octx.fillStyle = 'rgba(166, 155, 255, 0.9)';
        octx.font = `800 ${netPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText('CODE REVIEW SAFETY NET', w / 2, h / 2);
      });
      const netTextY = netY - Math.max(7, Math.round(netPx * 0.55));
      ctx.drawImage(netSprite.canvas, PLAYFIELD_W / 2 - netSprite.w / 2, netTextY - netSprite.h / 2, netSprite.w, netSprite.h);
      ctx.restore();
    }

    // 6. Paddle + Devin Otter riding on top
    drawPaddle();
    otter.draw(ctx, state.paddle.x, state.paddle.y - state.paddle.height / 2, milestonePx, milestoneMinY, otterScale);

    // 7. Sparks + trails (drawn before drop chips so sparks never cover chip labels)
    for (let i = 0; i < state.sparks.length; i++) {
      drawSpark(state.sparks[i]);
    }

    // 7b. Falling power-up / hazard chips (strictly clear of bricks, otter, and each other)
    const chipObstacles = mobileLayout ? [otterRect] : null;
    if (chipObstacles) {
      if (milestoneRect) chipObstacles.push(milestoneRect);
      if (pbBannerRect) chipObstacles.push(pbBannerRect);
      if (launchPromptRect) chipObstacles.push(launchPromptRect);
    }
    const chipMaxY = Math.min(netMaxY, state.paddle.y - state.paddle.height / 2);
    const placedChips = mobileLayout ? [] : null;
    if (state.mode !== 'level_clear') {
      const chipAlpha = state.mode === 'ready' ? 0.18 : 1;
      const forceCompact = mobileLayout && state.drops.length >= 5;
      // Place lowest (closest-to-paddle) chips first; when 5+ chips crowd on phone, place shortest-tether chips first so tight-tether tags like GPU get the closest slots
      const dropOrder = state.drops.length <= 1 ? state.drops : state.drops.slice().sort((a, b) => {
        if (forceCompact && Math.abs(b.y - a.y) < 36) {
          return a.label.length - b.label.length;
        }
        return b.y - a.y;
      });
      for (let i = 0; i < dropOrder.length; i++) {
        const chipRect = drawDropChip(
          dropOrder[i],
          chipObstacles,
          openMinY,
          chipMaxY,
          chipAlpha,
          launchPromptRect,
          forceCompact
        );
        if (chipRect && placedChips) {
          placedChips.push(chipRect);
        }
      }
    }

    // 8. Particles
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 9. Power-up labels (stacked above the otter) + Chain & score popups (hidden during LEVEL CLEARED)
    if (state.mode !== 'level_clear') {
      const popupObstacles = [];
      if (mobileLayout && placedChips) {
        for (let i = 0; i < placedChips.length; i++) popupObstacles.push(placedChips[i]);
        for (let i = 0; i < state.sparks.length; i++) {
          const s = state.sparks[i];
          popupObstacles.push({ x1: s.x - 28, y1: s.y - 28, x2: s.x + 28, y2: s.y + 28 });
        }
        popupObstacles.push(otterRect);
      }
      if (milestoneRect) {
        popupObstacles.push(milestoneRect);
      }
      if (pbBannerRect) {
        popupObstacles.push(pbBannerRect);
      }

      // First pass: power-up labels always drawn above the otter and stacked cleanly so they never cover each other
      const powerupPopups = [];
      const otherPopups = [];
      for (let i = 0; i < state.popups.length; i++) {
        if (state.popups[i].isPowerup) powerupPopups.push(state.popups[i]);
        else otherPopups.push(state.popups[i]);
      }
      if (powerupPopups.length > 0) {
        const powerupObstacles = popupObstacles.slice();
        const stackMinY = mobileLayout ? openMinY : (state.bricks.length > 0 ? Math.min(otterTopY - 80, brickFloorY + 10) : 58);
        const stackMaxY = otterTopY - 4;
        // Place newest power-up closest above the otter, older ones stacked above it
        for (let i = powerupPopups.length - 1; i >= 0; i--) {
          const placedRect = drawPopup(powerupPopups[i], powerupObstacles, stackMinY, stackMaxY, true);
          if (placedRect) {
            powerupObstacles.push(placedRect);
            popupObstacles.push(placedRect);
          }
        }
      }
      for (let i = 0; i < otherPopups.length; i++) {
        const placedRect = drawPopup(otherPopups[i], mobileLayout ? popupObstacles : null, openMinY, netMaxY, false);
        if (placedRect && mobileLayout) {
          popupObstacles.push(placedRect);
        }
      }
    }

    // 10. In-canvas banners (Ready prompt, NEW BEST!, Level Clear)
    drawInCanvasBanners(pbBannerRect);

    ctx.restore();
  }

  function drawPlayfieldChrome() {
    const legendPx = canvasFontPx(11, 9);
    const legendY = canvasScale < 0.65 ? Math.max(26, Math.round(legendPx * 0.72 + 4)) : 26;
    const chromeH = Math.max(52, Math.ceil(legendY + legendPx * 0.8 + 8));
    const sprite = getCachedSprite(`chrome|${legendPx}|${legendY}`, PLAYFIELD_W, chromeH, (octx) => {
      const sq = canvasScale < 0.65 ? Math.max(9, Math.round(legendPx * 0.58)) : 9;
      const gap = canvasScale < 0.65 ? Math.max(12, Math.round(legendPx * 0.45)) : 9;
      octx.font = `700 ${legendPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      octx.letterSpacing = canvasScale < 0.65 ? '0.4px' : '1.5px';
      octx.fillStyle = 'rgba(200, 188, 220, 0.78)';
      octx.textAlign = 'left';
      octx.textBaseline = 'middle';
      octx.fillText('THE FIREWALL', 24, legendY);

      octx.textAlign = 'right';
      const legacyLabel = 'LEGACY FIREWALLS';
      const bugLabel = 'BUG BRICKS';
      const rightX = PLAYFIELD_W - 24;
      const legacyW = octx.measureText(legacyLabel).width;
      const bugW = octx.measureText(bugLabel).width;

      octx.fillStyle = 'rgba(200, 188, 220, 0.82)';
      octx.fillText(legacyLabel, rightX, legendY);
      octx.fillStyle = '#878A9E';
      octx.fillRect(rightX - legacyW - gap - sq, legendY - sq / 2, sq, sq);

      const bugRightX = rightX - legacyW - gap * 2 - sq - 10;
      octx.fillStyle = 'rgba(200, 188, 220, 0.82)';
      octx.fillText(bugLabel, bugRightX, legendY);
      octx.fillStyle = '#F7A85C';
      octx.fillRect(bugRightX - bugW - gap - sq, legendY - sq / 2, sq, sq);
    });
    ctx.drawImage(sprite.canvas, 0, 0, sprite.w, sprite.h);
  }

  function drawLightingGlows() {
    ctx.save();
    // Paddle glow
    const p = state.paddle;
    const pGrad = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, 130);
    pGrad.addColorStop(0, 'rgba(255, 210, 122, 0.22)');
    pGrad.addColorStop(1, 'rgba(255, 210, 122, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 130, 0, Math.PI * 2);
    ctx.fill();

    // Spark ambient halos
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      const rad = s.fireball ? 130 : 100;
      const g = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, rad);
      if (s.fireball) {
        g.addColorStop(0, 'rgba(255, 154, 61, 0.36)');
        g.addColorStop(1, 'rgba(255, 154, 61, 0)');
      } else {
        g.addColorStop(0, 'rgba(142, 244, 255, 0.28)');
        g.addColorStop(1, 'rgba(142, 244, 255, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBrick(b, targetCtx) {
    const c = targetCtx || ctx;
    c.save();
    const grad = c.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    grad.addColorStop(0, b.colors.top);
    grad.addColorStop(0.5, b.colors.mid);
    grad.addColorStop(1, b.colors.bottom);

    c.fillStyle = grad;
    c.beginPath();
    c.roundRect(b.x, b.y, b.w, b.h, 8);
    c.fill();

    // Crisp top bevel highlight
    c.strokeStyle = b.hitFlash > 0 ? '#FFFFFF' : 'rgba(255, 255, 255, 0.32)';
    c.lineWidth = b.hitFlash > 0 ? 2.5 : 1.2;
    c.beginPath();
    c.roundRect(b.x + 0.6, b.y + 0.6, b.w - 1.2, b.h - 1.2, 7.5);
    c.stroke();

    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;

    if (b.kind === 'legacy') {
      // LEGACY label (cached offscreen for Level 3 mobile FPS)
      const legPx = Math.min(20, canvasFontPx(11, 8));
      const legColor = b.textColor || '#DDE1EE';
      const legSprite = getCachedSprite(`legacy|${legPx}|${legColor}`, Math.ceil(legPx * 5.2), Math.ceil(legPx * 1.4), (octx, w, h) => {
        octx.fillStyle = legColor;
        octx.font = `800 ${legPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        octx.textAlign = 'left';
        octx.textBaseline = 'middle';
        octx.fillText('LEGACY', 0, h / 2 + 0.5);
      });
      c.drawImage(legSprite.canvas, b.x + 12, cy - legSprite.h / 2, legSprite.w, legSprite.h);

      // Progressive crack lines based on damage taken (3 -> 2 -> 1)
      const damage = b.maxHits - b.hits;
      c.strokeStyle = b.crackColor || '#3F4152';
      c.lineWidth = 2;
      c.lineCap = 'round';
      c.lineJoin = 'round';

      // Base subtle crack icon on right
      c.beginPath();
      c.moveTo(b.x + b.w - 30, b.y + 10);
      c.lineTo(b.x + b.w - 24, cy);
      c.lineTo(b.x + b.w - 28, b.y + b.h - 10);
      c.stroke();

      if (damage >= 1) {
        c.beginPath();
        c.moveTo(b.x + b.w - 24, cy);
        c.lineTo(b.x + b.w - 12, cy - 6);
        c.moveTo(b.x + 48, b.y + 4);
        c.lineTo(b.x + 56, cy - 2);
        c.lineTo(b.x + 51, b.y + b.h - 6);
        c.stroke();
      }
      if (damage >= 2) {
        c.strokeStyle = '#242533';
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(b.x + 18, b.y + 4);
        c.lineTo(b.x + 32, cy + 3);
        c.lineTo(b.x + 24, b.y + b.h - 4);
        c.moveTo(b.x + 56, cy - 2);
        c.lineTo(b.x + 76, cy + 8);
        c.lineTo(b.x + 88, b.y + b.h - 4);
        c.stroke();
      }
    } else {
      // Cute crisp bug icon centered on Bug Brick
      c.fillStyle = 'rgba(28, 18, 34, 0.52)';
      c.strokeStyle = 'rgba(28, 18, 34, 0.58)';
      c.lineWidth = 1.6;
      // Body
      c.beginPath();
      c.ellipse(cx, cy + 1, 5.5, 6.5, 0, 0, Math.PI * 2);
      c.fill();
      // Head
      c.beginPath();
      c.arc(cx, cy - 6, 3.2, 0, Math.PI * 2);
      c.fill();
      // Legs (3 per side)
      for (let side = -1; side <= 1; side += 2) {
        c.beginPath();
        c.moveTo(cx + side * 5, cy - 2);
        c.lineTo(cx + side * 9.5, cy - 4);
        c.moveTo(cx + side * 5.5, cy + 1.5);
        c.lineTo(cx + side * 10, cy + 1.5);
        c.moveTo(cx + side * 5, cy + 5);
        c.lineTo(cx + side * 9.5, cy + 7.5);
        c.stroke();
      }
    }

    c.restore();
  }

  const DROP_SHORT_TAGS = {
    autopilot: 'AP',
    code_review: 'CR',
    refactor: 'RF',
    cache_hit: 'CH',
    hotfix: 'HF',
    parallel_agents: 'PA',
    gpu_mode: 'GPU',
    memory_leak: 'ML'
  };

  function getDropChipSprite(d, chipPx, isMobile, compact) {
    const label = compact ? (DROP_SHORT_TAGS[d.id] || d.label.slice(0, 3).toUpperCase()) : d.label;
    const drawPx = compact ? Math.max(12, Math.round(chipPx * 0.78)) : chipPx;
    const key = `chip|${d.id}|${label}|${d.color}|${drawPx}|${isMobile ? 1 : 0}|${compact ? 1 : 0}`;
    const cached = textSpriteCache.get(key);
    if (cached) return cached;
    ctx.save();
    ctx.font = `800 ${drawPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    let pillW = d.w;
    let pillH = d.h;
    if (compact) {
      const textW = ctx.measureText(label).width;
      pillW = Math.max(Math.ceil(textW + drawPx * 0.34), Math.ceil(drawPx * 1.45));
      pillH = Math.max(20, Math.ceil(drawPx * 1.05));
    } else if (isMobile) {
      const textW = ctx.measureText(label).width;
      pillW = Math.min(PLAYFIELD_W - 32, Math.max(d.w, Math.ceil(textW + drawPx * 0.85)));
      pillH = Math.max(d.h, Math.ceil(drawPx * 1.34));
    }
    ctx.restore();
    const pad = compact ? 6 : 10;
    const entry = getCachedSprite(key, pillW + pad * 2, pillH + pad * 2, (octx, w, h) => {
      octx.fillStyle = 'rgba(24, 17, 36, 0.94)';
      octx.strokeStyle = d.color;
      octx.lineWidth = isMobile ? (compact ? 2 : 2.4) : 1.8;
      octx.shadowColor = d.color;
      octx.shadowBlur = compact ? 5 : 8;
      octx.beginPath();
      octx.roundRect(pad, pad, pillW, pillH, compact ? 8 : 10);
      octx.fill();
      octx.stroke();

      octx.shadowBlur = 0;
      octx.font = `800 ${drawPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      octx.fillStyle = d.color;
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText(label, w / 2, h / 2 + 0.5);
    });
    entry.pillW = pillW;
    entry.pillH = pillH;
    entry.pad = pad;
    return entry;
  }

  function resolveDropChipRect(cx, cy, w, h, obstacles, minY, maxY, maxLift, maxSideways) {
    const padX = 12;
    const minX = w / 2 + padX;
    const maxX = PLAYFIELD_W - w / 2 - padX;
    const loY = minY + h / 2;
    const hiY = maxY - h / 2;
    if (loY > hiY) return null;
    // Never draw lower than the chip itself (once below bricks) or below maxY (top of paddle)
    const effectiveHiY = Math.min(hiY, Math.max(loY, cy));
    const effectiveLoY = Math.max(loY, cy - (typeof maxLift === 'number' ? maxLift : 150));
    if (effectiveLoY > effectiveHiY) return null;
    const anchorX = clamp(cx, minX, maxX);
    const baseY = clamp(cy, effectiveLoY, effectiveHiY);

    const fits = (x, y) => {
      const rx1 = x - w / 2 - 2;
      const ry1 = y - h / 2 - 2;
      const rx2 = x + w / 2 + 2;
      const ry2 = y + h / 2 + 2;
      for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        if (rx1 < o.x2 && rx2 > o.x1 && ry1 < o.y2 && ry2 > o.y1) return false;
      }
      return true;
    };

    if (fits(anchorX, baseY)) return { x: anchorX, y: baseY };

    // Keep each label strictly inside [effectiveLoY, effectiveHiY] (<= 150u above chip, never below chip or paddle top, never over bricks) and <= 1 chip width sideways
    const stepY = Math.max(8, Math.round(h * 0.2));
    const sideSpan = typeof maxSideways === 'number' ? maxSideways : w;
    const dxFracs = [0, -0.22, 0.22, -0.45, 0.45, -0.68, 0.68, -0.9, 0.9, -0.98, 0.98];
    const maxUpSteps = Math.ceil((baseY - effectiveLoY) / stepY) + 1;

    for (let k = 0; k < dxFracs.length; k++) {
      const tx = clamp(anchorX + Math.round(dxFracs[k] * sideSpan), minX, maxX);
      for (let u = 0; u <= maxUpSteps; u++) {
        const ty = Math.max(effectiveLoY, baseY - u * stepY);
        if (fits(tx, ty)) return { x: tx, y: ty };
        if (ty <= effectiveLoY) break;
      }
    }

    return null;
  }

  function drawDropChip(d, chipObstacles, openMinY, maxChipY, alpha, hideBehindRect, forceCompact) {
    const isMobile = canvasScale < 0.65;
    const chipPx = canvasFontPx(10, 9);
    let sprite = getDropChipSprite(d, chipPx, isMobile, Boolean(forceCompact));
    let pillW = sprite.pillW;
    let pillH = sprite.pillH;

    let drawX = clamp(d.x, pillW / 2 + 12, PLAYFIELD_W - pillW / 2 - 12);
    let drawY = d.y;
    const drawAlpha = typeof alpha === 'number' ? alpha : 1;
    if (chipObstacles) {
      const minY = typeof openMinY === 'number' ? openMinY : 58;
      const maxY = typeof maxChipY === 'number' ? maxChipY : (PLAYFIELD_H - 18);
      // Strict per-chip tether cap: <= 168 units (~1.105 x CHIP_W=152, strictly under Vader's 170u / Yoda's 1.24 bar)
      const maxSide = Math.round(CHIP_W * 1.105);
      const padX = 12;
      const minX = pillW / 2 + padX;
      const maxX = PLAYFIELD_W - pillW / 2 - padX;
      const loY = minY + pillH / 2;
      const hiY = Math.max(loY, maxY - pillH / 2);
      const effHiY = Math.min(hiY, Math.max(loY, d.y));
      const effLoY = Math.min(effHiY, Math.max(loY, d.y - 150));
      const anchorX = clamp(d.x, minX, maxX);
      const baseY = clamp(d.y, effLoY, effHiY);

      const fitsRect = (x, y, w, h) => {
        const rx1 = x - w / 2 - 2;
        const ry1 = y - h / 2 - 2;
        const rx2 = x + w / 2 + 2;
        const ry2 = y + h / 2 + 2;
        for (let i = 0; i < chipObstacles.length; i++) {
          const o = chipObstacles[i];
          if (rx1 < o.x2 && rx2 > o.x1 && ry1 < o.y2 && ry2 > o.y1) return false;
        }
        return true;
      };

      let pos = null;
      // Fast path (once-per-spawn / cached packing): reuse the drop's previous (dx, lift) if still obstacle-free and within tether
      if (forceCompact && typeof d._packedDx === 'number') {
        const cx = clamp(anchorX + d._packedDx, minX, maxX);
        const cy = clamp(baseY - (d._packedLift || 0), effLoY, effHiY);
        if (Math.abs(cx - d.x) <= maxSide && (d.y - cy) <= 150 && fitsRect(cx, cy, pillW, pillH)) {
          pos = { x: cx, y: cy };
        }
      }

      if (!pos && !forceCompact) {
        pos = resolveDropChipRect(d.x, d.y, pillW, pillH, chipObstacles, minY, maxY, 150, Math.min(pillW, maxSide));
      }

      if (!pos) {
        if (!forceCompact) {
          sprite = getDropChipSprite(d, chipPx, isMobile, true);
          pillW = sprite.pillW;
          pillH = sprite.pillH;
        }
        const cMinX = pillW / 2 + padX;
        const cMaxX = PLAYFIELD_W - pillW / 2 - padX;
        const cLoY = minY + pillH / 2;
        const cHiY = Math.max(cLoY, maxY - pillH / 2);
        const cEffHiY = Math.min(cHiY, Math.max(cLoY, d.y));
        const cEffLoY = Math.min(cEffHiY, Math.max(cLoY, d.y - 150));
        const cAnchorX = clamp(d.x, cMinX, cMaxX);
        const cBaseY = clamp(d.y, cEffLoY, cEffHiY);
        const stepY = Math.max(4, Math.round(pillH * 0.25));
        const maxUpSteps = Math.ceil((cBaseY - cEffLoY) / stepY) + 1;
        // Pack compact tags strictly within <= 168u of d.x (1.105 x CHIP_W) and strictly clear of otter & bricks, never below d.y
        const stepX = 4;
        outer: for (let dx = 0; dx <= maxSide; dx += stepX) {
          const xs = dx === 0 ? [cAnchorX] : [cAnchorX - dx, cAnchorX + dx];
          for (let xi = 0; xi < xs.length; xi++) {
            const tx = xs[xi];
            if (tx < cMinX || tx > cMaxX || Math.abs(tx - d.x) > maxSide) continue;
            for (let u = 0; u <= maxUpSteps; u++) {
              const ty = Math.max(cEffLoY, cBaseY - u * stepY);
              if (fitsRect(tx, ty, pillW, pillH)) {
                pos = { x: tx, y: ty };
                break outer;
              }
              if (ty <= cEffLoY) break;
            }
          }
        }
        // No-free-spot fallback: stay strictly inside [cEffLoY, cEffHiY] (never below chip/paddle, never over bricks, lift <= 150)
        // and strictly clear of otter & other tags, widening horizontally only as far as needed so tags never stack.
        if (!pos) {
          const maxWide = Math.max(PLAYFIELD_W - cAnchorX, cAnchorX);
          outerWide: for (let dx = maxSide + stepX; dx <= maxWide; dx += stepX) {
            const xs = [cAnchorX - dx, cAnchorX + dx];
            for (let xi = 0; xi < xs.length; xi++) {
              const tx = xs[xi];
              if (tx < cMinX || tx > cMaxX) continue;
              for (let u = 0; u <= maxUpSteps; u++) {
                const ty = Math.max(cEffLoY, cBaseY - u * stepY);
                if (fitsRect(tx, ty, pillW, pillH)) {
                  pos = { x: tx, y: ty };
                  break outerWide;
                }
                if (ty <= cEffLoY) break;
              }
            }
          }
        }
        if (!pos) {
          pos = { x: cAnchorX, y: cEffLoY };
        }
        d._packedDx = pos.x - d.x;
        d._packedLift = Math.max(0, cBaseY - pos.y);
      }
      drawX = pos.x;
      drawY = pos.y;
    }

    const chipRect = {
      x1: drawX - pillW / 2 - 2,
      y1: drawY - pillH / 2 - 2,
      x2: drawX + pillW / 2 + 2,
      y2: drawY + pillH / 2 + 2
    };
    if (hideBehindRect && rectsOverlap(chipRect, hideBehindRect)) {
      return null;
    }
    if (chipObstacles) {
      chipObstacles.push(chipRect);
    }

    d._drawX = drawX;
    d._drawY = drawY;
    d._drawW = pillW;
    d._drawH = pillH;
    ctx.save();
    if (drawAlpha < 1) {
      ctx.globalAlpha = drawAlpha;
    }
    ctx.drawImage(sprite.canvas, drawX - sprite.w / 2, drawY - sprite.h / 2, sprite.w, sprite.h);
    ctx.restore();
    return chipRect;
  }

  function drawPaddle() {
    ctx.save();
    const p = state.paddle;
    const x = p.x - p.width / 2;
    const y = p.y - p.height / 2;

    // Outer pink/amber/cyan glow
    ctx.shadowColor = state.leakTimer > 0 ? '#FF7A93' : state.autopilotTimer > 0 ? '#7CEBFF' : p.glow;
    ctx.shadowBlur = 16;

    const grad = ctx.createLinearGradient(x, y, x, y + p.height);
    if (state.leakTimer > 0) {
      grad.addColorStop(0, '#FFB4C4');
      grad.addColorStop(1, '#E65C7B');
    } else if (state.autopilotTimer > 0) {
      grad.addColorStop(0, '#B5F6FF');
      grad.addColorStop(1, '#4CC9F0');
    } else {
      grad.addColorStop(0, p.colorTop);
      grad.addColorStop(1, p.colorBottom);
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, p.width, p.height, p.height / 2);
    ctx.fill();

    // Inner bright sheen
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.roundRect(x + 8, y + 2.5, p.width - 16, 3.5, 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSpark(s) {
    ctx.save();
    // Comet trail
    const len = s.trail.length;
    for (let i = 0; i < len; i++) {
      const pt = s.trail[i];
      const frac = (i + 1) / len;
      ctx.globalAlpha = frac * (s.fireball ? 0.55 : 0.4);
      ctx.fillStyle = s.fireball ? '#FF9A3D' : s.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, s.r * frac * (s.fireball ? 1.15 : 0.85), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Spark body
    ctx.shadowColor = s.fireball ? '#FF9A3D' : s.color;
    ctx.shadowBlur = s.fireball ? 22 : 16;

    const grad = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, s.r * 1.2);
    if (s.fireball) {
      grad.addColorStop(0, '#FFF8D6');
      grad.addColorStop(0.55, '#FFAE42');
      grad.addColorStop(1, '#FF5722');
    } else {
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.55, s.color);
      grad.addColorStop(1, 'rgba(142, 244, 255, 0.25)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();

    // 4-point Cognition star flare inside the spark
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    const flare = s.r * 1.45;
    const inner = s.r * 0.35;
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? flare : inner;
      const a = (i * Math.PI) / 4;
      const px = s.x + Math.cos(a) * rad;
      const py = s.y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function getPopupSprite(pop, titlePx, subPx, isMobile) {
    const key = `pop|${pop.title || ''}|${pop.pointsText || ''}|${pop.color || ''}|${pop.big ? 1 : 0}|${titlePx}|${subPx}|${isMobile ? 1 : 0}`;
    const cached = textSpriteCache.get(key);
    if (cached) return cached;

    const titleFont = pop.big
      ? `900 italic ${titlePx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
      : `800 italic ${titlePx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const subFont = `800 ${subPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;

    ctx.save();
    let maxW = 0;
    if (pop.title) {
      ctx.font = titleFont;
      maxW = Math.max(maxW, ctx.measureText(pop.title).width);
    }
    if (pop.pointsText) {
      ctx.font = subFont;
      maxW = Math.max(maxW, ctx.measureText(pop.pointsText).width);
    }
    ctx.restore();

    const yOff = pop.title && pop.pointsText
      ? (isMobile ? Math.round(titlePx * 0.56 + subPx * 0.48) : 20)
      : 0;
    const totalH = (pop.title && pop.pointsText)
      ? Math.round(titlePx * 0.5 + yOff + subPx * 0.5)
      : Math.round((pop.title ? titlePx : subPx) * 1.1);
    const padX = Math.max(12, Math.ceil(titlePx * 0.35));
    const padY = Math.max(10, Math.ceil(titlePx * 0.25));
    const spriteW = Math.ceil(maxW) + padX * 2;
    const spriteH = totalH + padY * 2;
    const centerOffsetY = (pop.title && pop.pointsText) ? yOff / 2 : 0;

    const entry = getCachedSprite(key, spriteW, spriteH, (octx, w, h) => {
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.lineJoin = 'round';
      const titleY = h / 2 - centerOffsetY;
      if (pop.title) {
        octx.font = titleFont;
        octx.lineWidth = isMobile ? Math.max(4, Math.round(titlePx * 0.16)) : 4;
        octx.strokeStyle = 'rgba(20, 14, 28, 0.92)';
        octx.strokeText(pop.title, w / 2, titleY);
        octx.fillStyle = pop.color || '#FFD166';
        octx.fillText(pop.title, w / 2, titleY);
      }
      if (pop.pointsText) {
        octx.font = subFont;
        octx.lineWidth = isMobile ? Math.max(3, Math.round(subPx * 0.16)) : 3;
        octx.strokeStyle = 'rgba(20, 14, 28, 0.92)';
        octx.strokeText(pop.pointsText, w / 2, titleY + yOff);
        octx.fillStyle = '#F6EFE4';
        octx.fillText(pop.pointsText, w / 2, titleY + yOff);
      }
    });
    entry.maxW = Math.ceil(maxW);
    entry.totalH = totalH;
    entry.centerOffsetY = centerOffsetY;
    return entry;
  }

  function drawPopup(pop, obstacles, openMinY, openMaxY, preferAboveOtter) {
    const isMobile = canvasScale < 0.65;
    const titlePx = pop.big ? canvasFontPx(24, 11.5) : canvasFontPx(17, 10);
    const subPx = canvasFontPx(14, 9);
    const sprite = getPopupSprite(pop, titlePx, subPx, isMobile);
    const maxW = sprite.maxW;
    const totalH = sprite.totalH;
    const centerOffsetY = sprite.centerOffsetY;

    let drawX = clamp(preferAboveOtter ? state.paddle.x : pop.x, maxW / 2 + 18, PLAYFIELD_W - maxW / 2 - 18);
    let drawY = pop.y;
    let placedRect = null;

    if (obstacles) {
      const minY = typeof openMinY === 'number' ? openMinY : 58;
      const maxY = typeof openMaxY === 'number' ? openMaxY : (PLAYFIELD_H - 18);
      const desiredCenterY = preferAboveOtter
        ? clamp(Math.min(drawY + centerOffsetY, maxY - totalH / 2), minY + totalH / 2, Math.max(minY + totalH / 2, maxY - totalH / 2))
        : Math.max(drawY + centerOffsetY, minY + totalH / 2);
      const pos = resolveRect(drawX, desiredCenterY, maxW + 12, totalH + 6, obstacles, minY, maxY, false);
      if (!pos) {
        return null;
      }
      drawX = pos.x;
      drawY = pos.y - centerOffsetY;
      placedRect = {
        x1: pos.x - maxW / 2 - 8,
        y1: pos.y - totalH / 2 - 6,
        x2: pos.x + maxW / 2 + 8,
        y2: pos.y + totalH / 2 + 6
      };
    }

    const a = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(sprite.canvas, drawX - sprite.w / 2, drawY + centerOffsetY - sprite.h / 2, sprite.w, sprite.h);
    ctx.restore();
    return placedRect;
  }

  function drawInCanvasBanners(pbBannerRect) {
    ctx.save();
    const isMobile = canvasScale < 0.65;

    if (state.mode === 'ready') {
      const isTouchLayout = window.innerWidth <= 720 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const pulse = 0.78 + 0.22 * Math.sin(performance.now() * 0.005);
      ctx.globalAlpha = pulse;

      const promptText = isTouchLayout
        ? 'TAP TO LAUNCH · DRAG TO STEER'
        : 'PRESS SPACE OR CLICK TO LAUNCH';
      const promptPx = isMobile
        ? canvasFontPx(20, 10.5)
        : 20;

      let pillW = isTouchLayout ? 520 : 480;
      let pillH = isTouchLayout ? 42 : 40;
      let pillY = 544;
      if (isMobile) {
        ctx.font = `900 ${promptPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        pillW = Math.min(PLAYFIELD_W - 28, Math.max(520, Math.ceil(ctx.measureText(promptText).width + promptPx * 1.4)));
        pillH = Math.max(44, Math.ceil(promptPx * 1.55));
        pillY = isPortraitPlayfield ? (PLAYFIELD_H - pillH - 36) : Math.min(PLAYFIELD_H - pillH - 6, 536);
      }
      const promptSprite = getCachedSprite(`ready|${promptText}|${promptPx}|${pillW}x${pillH}`, pillW + 8, pillH + 8, (octx, w, h) => {
        octx.fillStyle = 'rgba(20, 14, 28, 0.82)';
        octx.strokeStyle = 'rgba(142, 244, 255, 0.6)';
        octx.lineWidth = isTouchLayout || isMobile ? 2.4 : 1.5;
        octx.beginPath();
        octx.roundRect(4, 4, pillW, pillH, 999);
        octx.fill();
        octx.stroke();

        octx.fillStyle = '#F6EFE4';
        octx.font = `${isTouchLayout || isMobile ? 900 : 800} ${promptPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(promptText, w / 2, h / 2);
      });
      ctx.drawImage(promptSprite.canvas, PLAYFIELD_W / 2 - promptSprite.w / 2, pillY - 4, promptSprite.w, promptSprite.h);
    }

    if (state.mode === 'level_clear') {
      ctx.globalAlpha = 1;
      const clrPx = canvasFontPx(28, 12);
      const bonusPx = canvasFontPx(14, 9.5);
      const clrText = `LEVEL ${String(state.displayLevelNum).padStart(2, '0')} CLEARED!`;
      const bonusText = state.levelClearBonusText || '';
      ctx.font = `900 italic ${clrPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const clrW = ctx.measureText(clrText).width;
      ctx.font = `700 ${bonusPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const bonusW = ctx.measureText(bonusText).width;
      const boxW = isMobile ? Math.min(PLAYFIELD_W - 36, Math.max(440, Math.ceil(Math.max(clrW, bonusW) + 84))) : 440;
      const boxH = isMobile ? Math.max(96, Math.ceil(clrPx + bonusPx + 58)) : 96;
      const boxY = Math.round(278 - boxH / 2);

      const clrSprite = getCachedSprite(`clear|${clrText}|${bonusText}|${clrPx}|${bonusPx}|${boxW}x${boxH}`, boxW + 8, boxH + 8, (octx, w) => {
        octx.fillStyle = 'rgba(20, 14, 28, 0.86)';
        octx.strokeStyle = '#5DE2B8';
        octx.lineWidth = 2.4;
        octx.beginPath();
        octx.roundRect(4, 4, boxW, boxH, 16);
        octx.fill();
        octx.stroke();

        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillStyle = '#5DE2B8';
        octx.font = `900 italic ${clrPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        octx.fillText(clrText, w / 2, 4 + Math.round(boxH * 0.37));

        octx.fillStyle = '#F6EFE4';
        octx.font = `700 ${bonusPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        octx.fillText(bonusText, w / 2, 4 + Math.round(boxH * 0.74));
      });
      ctx.drawImage(clrSprite.canvas, PLAYFIELD_W / 2 - clrSprite.w / 2, boxY - 4, clrSprite.w, clrSprite.h);
    }

    if (pbBannerRect && state.bannerTimer > 0 && state.bannerText) {
      const a = Math.min(1, state.bannerTimer * 1.4);
      ctx.globalAlpha = a;
      const banPx = canvasFontPx(15, 10);
      const pillW = pbBannerRect.w;
      const pillH = pbBannerRect.h;
      const pillX = pbBannerRect.x;
      const pillY = pbBannerRect.y;

      const banSprite = getCachedSprite(`ban|${state.bannerText}|${banPx}|${pillW}x${pillH}`, pillW + 8, pillH + 8, (octx, w, h) => {
        octx.fillStyle = 'rgba(20, 14, 28, 0.88)';
        octx.strokeStyle = '#5DE2B8';
        octx.lineWidth = 2.2;
        octx.beginPath();
        octx.roundRect(4, 4, pillW, pillH, 999);
        octx.fill();
        octx.stroke();

        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillStyle = '#5DE2B8';
        octx.font = `900 italic ${banPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        octx.fillText(state.bannerText, w / 2, h / 2);
      });
      ctx.drawImage(banSprite.canvas, pillX - banSprite.w / 2, pillY - 4, banSprite.w, banSprite.h);
    }

    ctx.restore();
  }

  // ---- HUD & Sidebar DOM Sync ----
  function updateHud() {
    elScore.textContent = formatNum(state.score);

    const pb = Math.max(state.personalBest, state.score);
    elPb.textContent = formatNum(pb);

    if (state.personalBest <= 0) {
      elToBeat.textContent = 'SET YOUR BEST';
      elPbBar.style.width = state.score > 0 ? '100%' : '0%';
    } else if (state.beatPbThisRun || state.score >= state.personalBest) {
      elToBeat.textContent = 'NEW BEST!';
      elPbBar.style.width = '100%';
    } else {
      const rem = state.personalBest - state.score;
      elToBeat.textContent = `${formatNum(rem)} TO BEAT`;
      const pct = clamp((state.score / state.personalBest) * 100, 0, 100);
      elPbBar.style.width = `${pct.toFixed(1)}%`;
    }

    elCombo.textContent = `×${Math.max(1, state.chain)}`;

    const lvl = getCurrentLevelData();
    const numStr = String(state.displayLevelNum).padStart(2, '0');
    elLevelNum.textContent = state.loopCount > 0 ? `LEVEL ${numStr} · LOOP ${state.loopCount + 1}` : `LEVEL ${numStr}`;
    elLevelName.textContent = (lvl && lvl.name) || 'Hello World';

    // Render hearts (3 baseline slots, expanding up to MAX_LIVES = 5 with Hotfix)
    const heartSlots = Math.max(3, Math.min(MAX_LIVES, state.lives));
    let heartsHtml = '';
    for (let i = 0; i < heartSlots; i++) {
      const filled = i < state.lives;
      heartsHtml += `<svg class="heart-svg ${filled ? '' : 'heart-empty'}" viewBox="0 0 24 22" aria-hidden="true">
        <path d="M12 20.5S2 14.2 2 7.4C2 4 4.6 1.5 7.8 1.5c1.9 0 3.6 1 4.2 2.4.6-1.4 2.3-2.4 4.2-2.4 3.2 0 5.8 2.5 5.8 5.9 0 6.8-10 13.1-10 13.1z"
          fill="${filled ? '#F29B7E' : 'none'}" stroke="#F29B7E" stroke-width="2"/>
      </svg>`;
    }
    elLives.innerHTML = heartsHtml;
    elLives.setAttribute('aria-label', `${state.lives} lives remaining`);
  }

  function isTouchDevice() {
    return window.innerWidth <= 720 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function updateStatusPill() {
    const isReady = state.mode === 'ready';
    if (btnLaunch) {
      if (isReady) {
        btnLaunch.classList.remove('hidden');
        if (elLaunchBtnText) {
          elLaunchBtnText.textContent = isTouchDevice() ? 'TAP TO LAUNCH' : 'LAUNCH (SPACE)';
        }
      } else {
        if (document.activeElement === btnLaunch) {
          btnLaunch.blur();
        }
        btnLaunch.classList.add('hidden');
      }
    }

    elStatusPill.className = isReady ? 'status-pill hidden' : 'status-pill';
    if (state.mode === 'playing') {
      elStatusText.textContent = 'GAME IN PROGRESS';
    } else if (state.mode === 'ready') {
      elStatusText.textContent = isTouchDevice() ? 'TAP TO LAUNCH' : 'LAUNCH (SPACE)';
    } else if (state.mode === 'paused') {
      elStatusPill.classList.add('status-paused');
      elStatusText.textContent = 'PAUSED';
    } else if (state.mode === 'level_clear') {
      elStatusText.textContent = 'LEVEL CLEAR!';
    } else if (state.mode === 'gameover') {
      elStatusPill.classList.add('status-gameover');
      elStatusText.textContent = 'GAME OVER';
    } else {
      elStatusText.textContent = 'LOADING...';
    }
  }

  function updatePowerupPanel() {
    // Parallel Agents
    const sparkCount = state.sparks.length;
    if (sparkCount > 1) {
      elPuParallel.classList.add('pu-active');
      elPuParallelBadge.textContent = `×${sparkCount} ACTIVE`;
    } else {
      elPuParallel.classList.remove('pu-active');
      elPuParallelBadge.textContent = 'READY';
    }

    // GPU Mode
    if (state.gpuTimer > 0) {
      elPuGpu.classList.add('pu-active-gpu');
      elPuGpuBadge.textContent = `${state.gpuTimer.toFixed(1)}s`;
      elPuGpuBar.style.width = `${clamp((state.gpuTimer / state.gpuMaxDuration) * 100, 0, 100)}%`;
    } else {
      elPuGpu.classList.remove('pu-active-gpu');
      elPuGpuBadge.textContent = 'READY';
      elPuGpuBar.style.width = '0%';
    }

    // Autopilot
    if (elPuAutopilot) {
      if (state.autopilotTimer > 0) {
        elPuAutopilot.classList.add('pu-active-autopilot');
        elPuAutopilotBadge.textContent = `${state.autopilotTimer.toFixed(1)}s`;
        elPuAutopilotBar.style.width = `${clamp((state.autopilotTimer / AUTOPILOT_DURATION) * 100, 0, 100)}%`;
      } else {
        elPuAutopilot.classList.remove('pu-active-autopilot');
        elPuAutopilotBadge.textContent = 'READY';
        elPuAutopilotBar.style.width = '0%';
      }
    }

    // Code Review
    if (elPuCodeReview) {
      if (state.codeReviewNet) {
        elPuCodeReview.classList.add('pu-active-codereview');
        elPuCodeReviewBadge.textContent = 'NET UP';
      } else {
        elPuCodeReview.classList.remove('pu-active-codereview');
        elPuCodeReviewBadge.textContent = 'READY';
      }
    }

    // Cache Hit
    if (elPuCacheHit) {
      if (state.cacheHitTimer > 0) {
        elPuCacheHit.classList.add('pu-active-cachehit');
        elPuCacheHitBadge.textContent = `2× ${state.cacheHitTimer.toFixed(1)}s`;
        elPuCacheHitBar.style.width = `${clamp((state.cacheHitTimer / CACHE_HIT_DURATION) * 100, 0, 100)}%`;
      } else {
        elPuCacheHit.classList.remove('pu-active-cachehit');
        elPuCacheHitBadge.textContent = 'READY';
        elPuCacheHitBar.style.width = '0%';
      }
    }

    // Memory Leak
    if (state.leakTimer > 0) {
      elPuLeak.classList.add('pu-active-leak');
      elPuLeakBadge.textContent = `${state.leakTimer.toFixed(1)}s`;
      elPuLeakBar.style.width = `${clamp((state.leakTimer / LEAK_DURATION) * 100, 0, 100)}%`;
    } else {
      elPuLeak.classList.remove('pu-active-leak');
      elPuLeakBadge.textContent = 'AVOID';
      elPuLeakBar.style.width = '0%';
    }
  }

  function renderLeaderboard() {
    const savedBoard = Storage.getDailyBoard();
    // Merge live YOU row during active play (before saving initials)
    const rows = savedBoard.map((entry) => Object.assign({ isYou: false }, entry));
    if (state.mode !== 'gameover' || !state.savedInitialsThisGameOver) {
      rows.push({
        name: 'YOU',
        initials: 'YOU',
        score: state.score,
        isYou: true
      });
    }
    rows.sort((a, b) => b.score - a.score);

    // Show top 6, and always keep saved player entries and live YOU row visible even after reload
    const visibleSet = new Set();
    for (let i = 0; i < Math.min(6, rows.length); i++) {
      visibleSet.add(i);
    }
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].isYou || (!rows[i].seed && i < 10)) {
        visibleSet.add(i);
      }
    }
    const visible = Array.from(visibleSet).sort((a, b) => a - b).map((idx) => rows[idx]);

    let html = '';
    for (let i = 0; i < visible.length; i++) {
      const r = visible[i];
      const rank = rows.indexOf(r) + 1;
      const rankStr = String(rank).padStart(2, '0');
      const safeInitials = String(r.initials || r.name || 'OT').slice(0, 2);
      const safeName = String(r.name || 'OTTER');
      const avatarHtml = r.isYou
        ? '<img src="assets/otter-ref.png" alt="" />'
        : `<span>${escapeHtml(safeInitials)}</span>`;
      html += `<li class="lb-row ${r.isYou ? 'lb-you' : ''}">
        <span class="lb-rank">${rankStr}</span>
        <span class="lb-avatar">${avatarHtml}</span>
        <span class="lb-name">${escapeHtml(safeName)}</span>
        <span class="lb-score">${formatNum(r.score)}</span>
      </li>`;
    }
    elLeaderboard.innerHTML = html;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  // ---- Controls & UI Events ----
  const ICON_SOUND_ON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  const ICON_SOUND_OFF = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
  const ICON_PAUSE = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>';
  const ICON_PLAY = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';

  function updatePauseButtonUi() {
    const paused = state.mode === 'paused';
    elPauseIcon.innerHTML = paused ? ICON_PLAY : ICON_PAUSE;
    if (elPauseLabel) elPauseLabel.textContent = paused ? 'RESUME' : 'PAUSE';
    btnPause.title = paused ? 'Resume (P / Esc)' : 'Pause (P / Esc)';
  }

  function togglePause(forcePause) {
    if (state.mode === 'playing' || state.mode === 'ready') {
      state.pausedFromMode = state.mode;
      state.mode = 'paused';
      overlayPause.classList.remove('hidden');
      updatePauseButtonUi();
      updateStatusPill();
    } else if (state.mode === 'paused' && !forcePause) {
      state.mode = state.pausedFromMode || 'playing';
      overlayPause.classList.add('hidden');
      updatePauseButtonUi();
      updateStatusPill();
    }
  }

  function updateMuteUi() {
    elMuteIcon.innerHTML = Sound.muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
    updatePauseButtonUi();
  }

  function clientXToPlayfieldX(clientX) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return PLAYFIELD_W / 2;
    return ((clientX - rect.left) / rect.width) * PLAYFIELD_W;
  }

  window.addEventListener('keydown', (e) => {
    const active = document.activeElement;
    const activeTag = active && active.tagName;

    // Let form inputs receive normal typing and Enter-to-submit
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      if (e.key === 'Escape') active.blur();
      return;
    }

    // Let focused buttons/links handle Space and Enter natively without serving or restarting
    if ((e.key === ' ' || e.key === 'Enter') && active && active.closest && active.closest('button, a[href]')) {
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      keys.left = true;
      e.preventDefault();
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      keys.right = true;
      e.preventDefault();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (state.mode === 'ready') {
        launchAttachedSparks();
      } else if (state.mode === 'paused') {
        togglePause(false);
      } else if (state.mode === 'gameover') {
        if (e.repeat) return;
        if (performance.now() - state.gameOverAt < 650) return;
        if (!formInitials.classList.contains('hidden') && !state.savedInitialsThisGameOver) {
          try { inputInitials.focus({ preventScroll: true }); } catch (_) {}
          return;
        }
        startNewRun();
      }
    } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      e.preventDefault();
      togglePause();
    } else if (e.key === 'm' || e.key === 'M') {
      Sound.toggleMute();
      updateMuteUi();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      keys.left = false;
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      keys.right = false;
    }
  });

  // Desktop mouse move & click on playfield
  canvas.addEventListener('mousemove', (e) => {
    if (touchDragging) return;
    pointerActive = true;
    pointerTargetX = clientXToPlayfieldX(e.clientX);
  });

  function snapPaddleToPlayfieldX(targetX) {
    const halfW = state.paddle.width / 2;
    const minX = 18 + halfW;
    const maxX = PLAYFIELD_W - 18 - halfW;
    state.paddle.x = Math.max(minX, Math.min(maxX, targetX));
    pointerActive = true;
    pointerTargetX = state.paddle.x;
    for (let i = 0; i < state.sparks.length; i++) {
      const s = state.sparks[i];
      if (s.attached) {
        s.x = state.paddle.x;
      }
    }
  }

  canvas.addEventListener('mousedown', (e) => {
    Sound.unlock();
    if (state.mode === 'ready') {
      snapPaddleToPlayfieldX(clientXToPlayfieldX(e.clientX));
      launchAttachedSparks();
    }
  });

  // Mobile touch: drag on HUD/playfield/hint-bar steers without scrolling; swiping on header/sidebar scrolls normally
  window.addEventListener('touchstart', (e) => {
    if (!e.touches.length) return;
    if (state.mode !== 'playing' && state.mode !== 'ready') return;
    const t = e.touches[0];
    if (e.target && e.target.closest && e.target.closest('button, input, a, .top-header, .overlay, .sidebar, .bottom-footer')) return;

    Sound.unlock();
    touchDragging = true;
    touchMoved = false;
    touchStartTime = performance.now();
    pointerActive = true;
    pointerTargetX = clientXToPlayfieldX(t.clientX);
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!touchDragging || !e.touches.length) return;
    e.preventDefault();
    touchMoved = true;
    pointerActive = true;
    pointerTargetX = clientXToPlayfieldX(e.touches[0].clientX);
  }, { passive: false });

  window.addEventListener('touchend', () => {
    if (!touchDragging) return;
    touchDragging = false;
    const elapsed = performance.now() - touchStartTime;
    if (!touchMoved && elapsed < 300 && state.mode === 'ready') {
      snapPaddleToPlayfieldX(pointerTargetX);
      launchAttachedSparks();
    }
  }, { passive: true });

  // Auto-pause when tab loses focus
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'playing') {
      togglePause(true);
    }
  });

  window.addEventListener('blur', () => {
    if (state.mode === 'playing') {
      togglePause(true);
    }
  });

  window.addEventListener('resize', () => {
    resizeCanvasBacking();
    updateStatusPill();
  });

  // Header & Overlay Buttons
  if (btnLaunch) {
    btnLaunch.addEventListener('click', () => {
      if (state.mode !== 'ready') return;
      Sound.unlock();
      launchAttachedSparks();
      btnLaunch.blur();
    });
  }

  btnMute.addEventListener('click', (e) => {
    Sound.unlock();
    Sound.toggleMute();
    updateMuteUi();
    if (e.detail > 0) btnMute.blur();
  });

  btnPause.addEventListener('click', (e) => {
    Sound.unlock();
    togglePause();
    if (e.detail > 0) btnPause.blur();
  });

  btnResume.addEventListener('click', () => {
    Sound.unlock();
    togglePause(false);
  });

  btnRestart.addEventListener('click', () => {
    Sound.unlock();
    startNewRun();
  });

  btnRetry.addEventListener('click', () => {
    Sound.unlock();
    startNewRun();
  });

  inputInitials.addEventListener('keydown', (e) => {
    if (e.key === ' ') {
      e.preventDefault();
    }
  });

  inputInitials.addEventListener('input', () => {
    const cleaned = inputInitials.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    if (inputInitials.value !== cleaned) {
      inputInitials.value = cleaned;
    }
  });

  formInitials.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state.savedInitialsThisGameOver) return;
    const fallback = Storage.getLastInitials();
    const initials = (inputInitials.value || fallback).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || fallback;
    Storage.recordDailyScore(initials, state.score);
    state.savedInitialsThisGameOver = true;
    formInitials.classList.add('hidden');
    renderLeaderboard();
  });

  // ---- Main RAF Loop (Fixed Timestep) ----
  let lastTime = performance.now();
  let accumulator = 0;
  let lastPowerupPanelSync = 0;

  function updatePowerupTimers(wallDt, nowMs) {
    if (state.mode !== 'playing' || wallDt <= 0) return;
    let active = false;
    let expired = false;

    if (state.gpuTimer > 0) {
      active = true;
      state.gpuTimer = Math.max(0, state.gpuTimer - wallDt);
      if (state.gpuTimer === 0) {
        expired = true;
        for (let i = 0; i < state.sparks.length; i++) {
          state.sparks[i].fireball = false;
        }
      }
    }

    if (state.autopilotTimer > 0) {
      active = true;
      state.autopilotTimer = Math.max(0, state.autopilotTimer - wallDt);
      if (state.autopilotTimer === 0) expired = true;
    }

    if (state.cacheHitTimer > 0) {
      active = true;
      state.cacheHitTimer = Math.max(0, state.cacheHitTimer - wallDt);
      if (state.cacheHitTimer === 0) expired = true;
    }

    if (state.leakTimer > 0) {
      active = true;
      state.leakTimer = Math.max(0, state.leakTimer - wallDt);
      if (state.leakTimer === 0) {
        expired = true;
        state.leakScale = 1;
        state.paddle.width = state.paddle.baseWidth;
      }
    }

    if (expired || (active && nowMs - lastPowerupPanelSync >= 100)) {
      lastPowerupPanelSync = nowMs;
      updatePowerupPanel();
    }
  }

  function frame(now) {
    const wallNow = performance.now();
    const rawDt = Math.max(0, (wallNow - lastTime) / 1000);
    lastTime = wallNow;
    const dt = Math.min(rawDt, 0.05);

    fpsFrames += 1;
    fpsAccum += rawDt;
    if (fpsAccum >= 0.5) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      fpsFrames = 0;
      fpsAccum = 0;
    }

    updatePowerupTimers(rawDt, wallNow);

    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      stepPhysics(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    render();
    requestAnimationFrame(frame);
  }

  // ---- Public API for Drop-in Assets (Luke / Dooku) & QA (Maul / Vader) ----
  global.FIREWALL_SMASH = {
    getState() {
      return {
        mode: state.mode,
        score: state.score,
        personalBest: state.personalBest,
        chain: Math.max(1, state.chain),
        levelNumber: state.displayLevelNum,
        levelName: (getCurrentLevelData() || {}).name,
        loopCount: state.loopCount,
        lives: state.lives,
        bricksRemaining: state.bricks.length,
        sparksCount: state.sparks.length,
        gpuTimer: state.gpuTimer,
        autopilotTimer: state.autopilotTimer,
        codeReviewNet: state.codeReviewNet,
        cacheHitTimer: state.cacheHitTimer,
        maxLives: MAX_LIVES,
        leakTimer: state.leakTimer,
        otterState: otter.state,
        fps: currentFps
      };
    },
    loadLevels(newLevels, newPowerups) {
      if (Array.isArray(newLevels) && newLevels.length > 0) {
        levels = newLevels;
        if (newPowerups && newPowerups.tables) {
          powerupTables = newPowerups.tables;
        }
        startNewRun();
        return true;
      }
      return false;
    },
    loadOtterSprite(spec) {
      return otter.loadSprite(spec);
    },
    setLevel(index) {
      if (!levels.length) return false;
      state.displayLevelNum = index + 1;
      state.loopCount = Math.floor(index / levels.length);
      loadLevel(index % levels.length);
      return true;
    },
    getDropLayouts() {
      return state.drops.map((d) => ({
        id: d.id,
        x: Math.round(d.x),
        y: Math.round(d.y),
        drawX: Math.round(typeof d._drawX === 'number' ? d._drawX : d.x),
        drawY: Math.round(typeof d._drawY === 'number' ? d._drawY : d.y),
        w: Math.round(d._drawW || d.w),
        h: Math.round(d._drawH || d.h),
        dx: Math.round(Math.abs((typeof d._drawX === 'number' ? d._drawX : d.x) - d.x)),
        lift: Math.round(d.y - (typeof d._drawY === 'number' ? d._drawY : d.y))
      }));
    },
    triggerHandsUp(label) {
      otter.triggerHandsUp(label || '+10K!');
    },
    spawnDrop(id, x, y) {
      const defs = {
        parallel_agents: { kind: 'powerup', label: 'PARALLEL AGENTS ×3', color: '#59D99B' },
        gpu_mode: { kind: 'powerup', label: 'GPU MODE', color: '#FFD166' },
        autopilot: { kind: 'powerup', label: 'AUTOPILOT 6s', color: '#7CEBFF' },
        code_review: { kind: 'powerup', label: 'CODE REVIEW NET', color: '#A69BFF' },
        refactor: { kind: 'powerup', label: 'REFACTOR ROW', color: '#FF9FD6' },
        cache_hit: { kind: 'powerup', label: 'CACHE HIT 2×', color: '#F7D76E' },
        hotfix: { kind: 'powerup', label: 'HOTFIX +1 LIFE', color: '#9BE8DC' },
        memory_leak: { kind: 'hazard', label: 'MEMORY LEAK', color: '#FF7A93' }
      };
      const def = defs[id];
      if (!def) return false;
      state.drops.push({
        id,
        kind: def.kind,
        label: def.label,
        color: def.color,
        x: typeof x === 'number' ? clamp(x, CHIP_W / 2 + 16, PLAYFIELD_W - CHIP_W / 2 - 16) : state.paddle.x,
        y: typeof y === 'number' ? y : Math.max(120, state.paddle.y - 160),
        w: CHIP_W,
        h: CHIP_H,
        vy: CHIP_FALL_SPEED
      });
      return true;
    }
  };

  // Init
  updateMuteUi();
  loadGameData();
  requestAnimationFrame(frame);
})(window);
