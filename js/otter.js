/* Firewall Smash — Artist Dooku's otter sprite atlas (TypingIdle + Celebrate) & milestone trigger */
(function (global) {
  'use strict';

  /**
   * Dooku's milestone helper: tracks highest 10,000-point mark reached so multiple
   * thresholds crossed in one score jump enqueue cleanly and never replay.
   */
  function makeMilestones(initialScore) {
    let highest = Math.max(0, Math.floor((initialScore || 0) / 10000));
    return function checkScore(score, enqueue) {
      const reached = Math.floor((score || 0) / 10000);
      while (highest < reached) {
        enqueue(++highest * 10000);
      }
    };
  }

  class OtterController {
    constructor() {
      this.state = 'typing'; // 'typing' | 'handsUp' | 'flinch'
      this.time = 0;
      this.clipElapsed = 0;
      this.handsUpLabel = '+10K!';
      this.flinchTimer = 0;
      this.flinchDuration = 0.35;
      this.worried = false;

      // Dooku atlas state
      this.atlas = null;
      this.atlasImages = {};
      this.atlasReady = false;
      this.queue = [];
      this.checkScore = makeMilestones(0);

      // Fallback reference image while atlas loads
      this.refImage = new Image();
      this.refLoaded = false;
      this.refImage.onload = () => {
        this.refLoaded = true;
      };
      this.refImage.src = 'assets/otter-ref.png';

      // Subtle key-glow & cheer sparkles
      this.keySparks = [];
      this._sparkSpawn = 0;
      this.cheerSparks = [];
      this._milestoneCache = new Map();

      this._loadDefaultAtlas();
    }

    async _loadDefaultAtlas() {
      try {
        const res = await fetch('assets/otter_atlas.json');
        if (!res.ok) return;
        const atlas = await res.json();
        this.loadAtlas(atlas);
      } catch (err) {
        console.warn('Could not load otter_atlas.json, using fallback:', err);
      }
    }

    loadAtlas(atlas) {
      if (!atlas || !atlas.animations) return false;
      this.atlas = atlas;
      this.atlasImages = {};
      const anims = atlas.animations;
      const urls = new Set();
      Object.keys(anims).forEach((k) => {
        if (anims[k] && anims[k].image) urls.add(anims[k].image);
      });

      let remaining = urls.size;
      if (remaining === 0) return false;

      urls.forEach((url) => {
        const img = new Image();
        img.onload = () => {
          remaining -= 1;
          if (remaining <= 0) {
            this.atlasReady = true;
          }
        };
        img.src = url;
        this.atlasImages[url] = img;
      });
      return true;
    }

    loadSprite(spec) {
      if (spec && spec.animations && spec.animations.TypingIdle) {
        return this.loadAtlas(spec);
      }
      return false;
    }

    resetMilestones(initialScore) {
      this.checkScore = makeMilestones(initialScore || 0);
      this.queue = [];
      this.state = 'typing';
      this.clipElapsed = 0;
      this.flinchTimer = 0;
    }

    /**
     * Call after any total score change. Enqueues Celebrate for each 10,000-point mark crossed.
     * Returns true if a new 10k milestone was triggered.
     */
    onScoreChange(totalScore) {
      let triggered = false;
      this.checkScore(totalScore, (threshold) => {
        const kLabel = `+${Math.round(threshold / 1000)}K!`;
        // Design doc: if one hit crosses two marks, play once (replace pending 10k with latest)
        if (!triggered) {
          this.triggerHandsUp(kLabel);
          triggered = true;
        } else {
          this.handsUpLabel = kLabel;
        }
      });
      return triggered;
    }

    triggerHandsUp(label) {
      this.handsUpLabel = label || '+10K!';
      this.state = 'handsUp';
      this.clipElapsed = 0;
      this._spawnCheerBurst();
    }

    _spawnCheerBurst() {
      for (let i = 0; i < 18; i++) {
        const angle = -Math.PI * 0.08 - Math.random() * Math.PI * 0.84;
        const speed = 75 + Math.random() * 140;
        this.cheerSparks.push({
          x: (Math.random() - 0.5) * 40,
          y: -58 + (Math.random() - 0.5) * 20,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 30,
          life: 0.75 + Math.random() * 0.45,
          maxLife: 1.2,
          color: i % 3 === 0 ? '#5DE2B8' : i % 3 === 1 ? '#FFD166' : '#8EF4FF',
          size: 3 + Math.random() * 3
        });
      }
    }

    triggerFlinch() {
      if (this.state === 'handsUp') return;
      this.state = 'flinch';
      this.flinchTimer = this.flinchDuration;
    }

    setWorried(isWorried) {
      this.worried = !!isWorried;
    }

    update(dt, isPlaying) {
      this.time += dt;
      this.clipElapsed += dt;

      if (this.state === 'flinch') {
        this.flinchTimer -= dt;
        if (this.flinchTimer <= 0) {
          this.state = 'typing';
          this.flinchTimer = 0;
        }
      }

      if (this.state === 'handsUp') {
        const cheerDur =
          this.atlas && this.atlas.animations && this.atlas.animations.Celebrate
            ? this.atlas.animations.Celebrate.duration
            : 1.75;
        if (this.clipElapsed >= cheerDur) {
          this.clipElapsed = 0;
          this.state = 'typing';
        }
      }

      // Subtle key-glow particles while typing
      if (this.state === 'typing') {
        this._sparkSpawn += dt;
        const interval = this.worried ? 0.16 : 0.28;
        if (this._sparkSpawn >= interval) {
          this._sparkSpawn = 0;
          this.keySparks.push({
            x: 12 + (Math.random() - 0.5) * 16,
            y: -28,
            vx: (Math.random() - 0.5) * 16,
            vy: -24 - Math.random() * 18,
            life: 0.55,
            maxLife: 0.55,
            color: Math.random() > 0.5 ? '#8EF4FF' : '#5DE2B8'
          });
        }
      }

      for (let i = this.keySparks.length - 1; i >= 0; i--) {
        const p = this.keySparks[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) this.keySparks.splice(i, 1);
      }

      for (let i = this.cheerSparks.length - 1; i >= 0; i--) {
        const p = this.cheerSparks[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 190 * dt;
        p.life -= dt;
        if (p.life <= 0) this.cheerSparks.splice(i, 1);
      }

      if (global.FirewallAudio) {
        global.FirewallAudio.tickTyping(dt, isPlaying && this.state === 'typing');
      }
    }

    draw(ctx, cx, paddleTopY, milestoneFontPx, milestoneMinY, scale) {
      ctx.save();
      const s = typeof scale === 'number' && scale > 0 ? scale : 1;
      const baseY = paddleTopY + Math.round(6 * s);
      const isHandsUp = this.state === 'handsUp';
      const isFlinch = this.state === 'flinch';

      // Flinch jitter offset
      const flinchX = isFlinch ? Math.sin(this.time * 65) * 5 * s : 0;

      // Soft cyan laptop glow behind otter
      const glowPulse = 0.26 + 0.1 * Math.sin(this.time * 16);
      const glowX = cx + 12 * s + flinchX;
      const glowY = baseY - 34 * s;
      const glowR = 42 * s;
      const screenGlow = ctx.createRadialGradient(glowX, glowY, 4 * s, glowX, glowY, glowR);
      screenGlow.addColorStop(0, `rgba(142, 244, 255, ${isHandsUp ? 0.42 : glowPulse})`);
      screenGlow.addColorStop(1, 'rgba(142, 244, 255, 0)');
      ctx.fillStyle = screenGlow;
      ctx.beginPath();
      ctx.arc(glowX, glowY, glowR, 0, Math.PI * 2);
      ctx.fill();

      if (this.atlasReady && this.atlas && this.atlas.animations) {
        const clipName = isHandsUp ? 'Celebrate' : 'TypingIdle';
        const clip = this.atlas.animations[clipName] || this.atlas.animations.TypingIdle;
        const img = this.atlasImages[clip.image];
        if (img && img.complete && clip.frames && clip.frames.length) {
          const fps = clip.fps || this.atlas.fps || 24;
          const rawIdx = Math.floor(this.clipElapsed * fps);
          const idx = clip.loop
            ? rawIdx % clip.frames.length
            : Math.min(rawIdx, clip.frames.length - 1);
          const f = clip.frames[idx];
          // Dooku README: art occupies ~85% of tile height; 118px tile gives ~100px otter seated cleanly on paddle
          const tileSize = Math.round(118 * s);
          const drawX = cx + flinchX - tileSize / 2;
          const drawY = baseY - tileSize + Math.round(10 * s);

          ctx.save();
          if (isFlinch) {
            ctx.translate(cx + flinchX, baseY);
            ctx.scale(1.07, 0.93);
            ctx.translate(-(cx + flinchX), -baseY);
          }
          ctx.drawImage(img, f.x, f.y, f.w, f.h, drawX, drawY, tileSize, tileSize);
          ctx.restore();
        }
      } else if (this.refLoaded) {
        // Fallback while atlas loads
        const drawH = Math.round(80 * s);
        const drawW = (this.refImage.naturalWidth / this.refImage.naturalHeight) * drawH;
        ctx.drawImage(this.refImage, cx + flinchX - drawW / 2, baseY - drawH, drawW, drawH);
      }

      // Worried sweat drop when spark threatens bottom
      if (this.worried && !isHandsUp && !isFlinch) {
        const dropY = baseY - 76 * s + ((this.time * 18) % 8) * s;
        ctx.fillStyle = '#8EF4FF';
        ctx.beginPath();
        ctx.moveTo(cx - 32 * s, dropY - 5 * s);
        ctx.quadraticCurveTo(cx - 27 * s, dropY + 2 * s, cx - 32 * s, dropY + 4 * s);
        ctx.quadraticCurveTo(cx - 37 * s, dropY + 2 * s, cx - 32 * s, dropY - 5 * s);
        ctx.fill();
      }

      // Flinch pink ring
      if (isFlinch) {
        ctx.strokeStyle = 'rgba(255, 122, 147, 0.85)';
        ctx.lineWidth = 3 * s;
        ctx.beginPath();
        ctx.arc(cx + flinchX, baseY - 46 * s, 44 * s, 0, Math.PI * 2);
        ctx.stroke();
      }

      this._drawOverlayEffects(ctx, cx, baseY, milestoneFontPx, milestoneMinY, s);
      ctx.restore();
    }

    getMilestoneRect(cx, paddleTopY, milestoneFontPx, milestoneMinY, scale) {
      if (this.state !== 'handsUp') return null;
      const s = typeof scale === 'number' && scale > 0 ? scale : 1;
      const baseY = paddleTopY + Math.round(6 * s);
      const cheerDur =
        this.atlas && this.atlas.animations && this.atlas.animations.Celebrate
          ? this.atlas.animations.Celebrate.duration
          : 1.75;
      const progress = Math.min(1, this.clipElapsed / cheerDur);
      const fontPx = milestoneFontPx || 18;
      const sprite = this._getMilestoneSprite(this.handsUpLabel, fontPx);
      let floatY = baseY - Math.round((fontPx > 18 ? 112 + Math.round((fontPx - 18) * 0.35) : 108) * s) - progress * 22 * s;
      let drawX = cx;
      const minCenterY = (typeof milestoneMinY === 'number' ? milestoneMinY : 16) + sprite.h / 2;
      if (floatY < minCenterY) {
        const otterHeadY = baseY - Math.round(100 * s);
        if (minCenterY + sprite.h / 2 <= otterHeadY) {
          floatY = minCenterY;
        } else {
          // Lowest bricks are right above the otter (e.g., Level 3): place beside the otter, clear of both bricks and otter
          floatY = Math.max(minCenterY, baseY - Math.round(62 * s));
          const sideOffset = Math.round(88 * s) + sprite.w / 2;
          drawX = cx >= 600 ? cx - sideOffset : cx + sideOffset;
        }
      }
      const clampedX = Math.max(sprite.w / 2 + 10, Math.min(1200 - sprite.w / 2 - 10, drawX));
      return {
        x: clampedX,
        y: floatY,
        w: sprite.w,
        h: sprite.h,
        x1: clampedX - sprite.w / 2 - 6,
        y1: floatY - sprite.h / 2 - 6,
        x2: clampedX + sprite.w / 2 + 6,
        y2: floatY + sprite.h / 2 + 6,
        sprite
      };
    }

    _getMilestoneSprite(label, fontPx) {
      const key = `${label}|${fontPx}`;
      const cached = this._milestoneCache.get(key);
      if (cached) return cached;
      if (this._milestoneCache.size >= 24) {
        const firstKey = this._milestoneCache.keys().next().value;
        this._milestoneCache.delete(firstKey);
      }
      const off = document.createElement('canvas');
      const octx = off.getContext('2d');
      const font = `900 italic ${fontPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const lw = fontPx > 18 ? Math.max(4, Math.round(fontPx * 0.18)) : 4;
      octx.font = font;
      const tw = Math.ceil(octx.measureText(label).width);
      const pad = lw + 10;
      const w = tw + pad * 2;
      const h = Math.ceil(fontPx * 1.35) + pad * 2;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      off.width = Math.max(1, Math.ceil(w * dpr));
      off.height = Math.max(1, Math.ceil(h * dpr));
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      octx.font = font;
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.lineWidth = lw;
      octx.lineJoin = 'round';
      octx.strokeStyle = 'rgba(20, 14, 28, 0.92)';
      octx.strokeText(label, w / 2, h / 2);
      octx.fillStyle = '#5DE2B8';
      octx.fillText(label, w / 2, h / 2);
      const entry = { canvas: off, w, h };
      this._milestoneCache.set(key, entry);
      return entry;
    }

    _drawOverlayEffects(ctx, cx, baseY, milestoneFontPx, milestoneMinY, scale) {
      const s = typeof scale === 'number' && scale > 0 ? scale : 1;
      for (let i = 0; i < this.keySparks.length; i++) {
        const p = this.keySparks[i];
        const a = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = a * 0.72;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(cx + p.x * s, baseY + p.y * s, 2 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < this.cheerSparks.length; i++) {
        const p = this.cheerSparks[i];
        const a = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(cx + p.x * s, baseY + p.y * s, p.size * a * s, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.state === 'handsUp') {
        const cheerDur =
          this.atlas && this.atlas.animations && this.atlas.animations.Celebrate
            ? this.atlas.animations.Celebrate.duration
            : 1.75;
        const progress = Math.min(1, this.clipElapsed / cheerDur);
        const alpha = progress < 0.12 ? progress / 0.12 : progress > 0.82 ? (1 - progress) / 0.18 : 1;
        const rect = this.getMilestoneRect(cx, baseY - Math.round(6 * s), milestoneFontPx, milestoneMinY, s);
        if (rect) {
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.drawImage(rect.sprite.canvas, rect.x - rect.w / 2, rect.y - rect.h / 2, rect.w, rect.h);
        }
      }

      ctx.globalAlpha = 1;
    }
  }

  global.OtterController = OtterController;
})(window);
