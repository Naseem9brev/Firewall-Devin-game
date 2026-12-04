/* Firewall Smash — localStorage persistence (Personal Best, Today's Top Otters, Mute) */
(function (global) {
  'use strict';

  const KEY_PB = 'firewall_smash_pb';
  const KEY_MUTE = 'firewall_smash_muted';
  const KEY_INITIALS = 'firewall_smash_initials';
  const KEY_DAILY_PREFIX = 'firewall_smash_daily_';

  const SEED_OTTERS = [
    { name: 'SparkyOtter', initials: 'SP', score: 24500, seed: true },
    { name: 'KernelBop', initials: 'KB', score: 18200, seed: true },
    { name: 'DebugBun', initials: 'DB', score: 13600, seed: true },
    { name: 'CacheFloof', initials: 'CF', score: 8900, seed: true },
    { name: 'PatchTail', initials: 'PT', score: 4500, seed: true }
  ];

  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return KEY_DAILY_PREFIX + y + '-' + m + '-' + day;
  }

  function safeGet(key) {
    try {
      return global.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      global.localStorage.setItem(key, value);
    } catch (_) {
      // ignore quota/private mode errors
    }
  }

  function getPersonalBest() {
    const raw = safeGet(KEY_PB);
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function setPersonalBest(score) {
    const clean = Math.max(0, Math.floor(score));
    if (clean > getPersonalBest()) {
      safeSet(KEY_PB, String(clean));
    }
    return getPersonalBest();
  }

  function getMuted() {
    return safeGet(KEY_MUTE) === '1';
  }

  function setMuted(muted) {
    safeSet(KEY_MUTE, muted ? '1' : '0');
  }

  function getLastInitials() {
    const raw = (safeGet(KEY_INITIALS) || 'DEV').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    return raw || 'DEV';
  }

  function setLastInitials(initials) {
    const clean = String(initials || 'DEV').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'DEV';
    safeSet(KEY_INITIALS, clean);
    return clean;
  }

  function getDailyBoard() {
    const key = todayKey();
    const raw = safeGet(key);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.slice(0, 10);
        }
      } catch (_) {
        // fall through to seed
      }
    }
    const seeded = SEED_OTTERS.map((e) => Object.assign({}, e));
    safeSet(key, JSON.stringify(seeded));
    return seeded;
  }

  function qualifiesForDailyBoard(score) {
    if (score <= 0) return false;
    const board = getDailyBoard();
    if (board.length < 10) return true;
    return score > board[board.length - 1].score;
  }

  function recordDailyScore(initials, score) {
    const cleanInitials = setLastInitials(initials);
    const cleanScore = Math.max(0, Math.floor(score));
    if (cleanScore <= 0) return getDailyBoard();

    const board = getDailyBoard();
    board.push({
      name: cleanInitials,
      initials: cleanInitials,
      score: cleanScore,
      seed: false,
      ts: Date.now()
    });
    board.sort((a, b) => b.score - a.score);
    const top10 = board.slice(0, 10);
    safeSet(todayKey(), JSON.stringify(top10));
    return top10;
  }

  global.FirewallStorage = {
    getPersonalBest,
    setPersonalBest,
    getMuted,
    setMuted,
    getLastInitials,
    setLastInitials,
    getDailyBoard,
    qualifiesForDailyBoard,
    recordDailyScore
  };
})(window);
