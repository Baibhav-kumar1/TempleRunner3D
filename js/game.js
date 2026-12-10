/**
 * Core Game Controller for TEMPLE RELIC — Ancient Escape
 * Gentle early-game ramp, progressive difficulty, gems, missions, leaderboard,
 * Webcam Hand Tracking, Smart Trackpad/Touch Sensor, and Low-Latency Voice Commands.
 */
(() => {
  const SAVE_KEY = "temple_relic_save_v1";

  const SKINS = {
    explorer: { name: "Relic Hunter", costCoins: 0, costGems: 0, shirt: [0.80, 0.62, 0.38], pants: [0.24, 0.20, 0.16], accent: [0.42, 0.24, 0.12] },
    crimson: { name: "Crimson Nomad", costCoins: 150, costGems: 0, shirt: [0.76, 0.18, 0.18], pants: [0.16, 0.14, 0.16], accent: [0.95, 0.72, 0.22] },
    jade: { name: "Jade Sentinel", costCoins: 300, costGems: 3, shirt: [0.18, 0.68, 0.54], pants: [0.12, 0.20, 0.22], accent: [0.88, 0.92, 0.70] },
    pharaoh: { name: "Sun Pharaoh", costCoins: 500, costGems: 6, shirt: [0.94, 0.76, 0.22], pants: [0.18, 0.15, 0.28], accent: [0.22, 0.85, 0.88] },
  };

  const MISSION_DEFS = [
    { id: "dist_150", title: "Courtyard Sprinter", desc: "Reach 150m in a single run", stat: "bestDist", target: 150, rewardCoins: 60 },
    { id: "dist_400", title: "Deep Jungle Explorer", desc: "Reach 400m in a single run", stat: "bestDist", target: 400, rewardCoins: 140 },
    { id: "coins_100", title: "Treasure Seeker", desc: "Collect 100 total Relic Coins", stat: "totalCoins", target: 100, rewardCoins: 100 },
    { id: "gems_5", title: "Jade Collector", desc: "Collect 5 total Emerald Gems", stat: "totalGems", target: 5, rewardCoins: 180 },
    { id: "turns_15", title: "Labyrinth Navigator", desc: "Complete 15 temple 90° turns", stat: "totalTurns", target: 15, rewardCoins: 120 },
  ];

  function loadSave() {
    const defaults = {
      bestScore: 0,
      bankCoins: 0,
      bankGems: 0,
      upgrades: { magnet: 0, shield: 0, boost: 0, multiplier: 0 },
      unlockedSkins: ["explorer"],
      activeSkin: "explorer",
      missionStats: { bestDist: 0, totalCoins: 0, totalGems: 0, totalTurns: 0 },
      claimedMissions: [],
      leaderboard: [],
      settings: {
        controlMode: "camera",
        fingerMode: "smart_sensor",
        sensitivity: 1.0,
        gfxQuality: "high",
        sensorMigratedV4: true,
      },
    };
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const merged = {
          ...defaults,
          ...parsed,
          upgrades: { ...defaults.upgrades, ...(parsed.upgrades || {}) },
          missionStats: { ...defaults.missionStats, ...(parsed.missionStats || {}) },
          settings: { ...defaults.settings, ...(parsed.settings || {}) },
        };
        if (!parsed.settings?.sensorMigratedV4) {
          merged.settings.sensitivity = 1.0;
          merged.settings.sensorMigratedV4 = true;
        }
        return merged;
      }
    } catch (_) {}
    return defaults;
  }

  function writeSave(data) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  const save = loadSave();
  const audio = new window.TempleAudio();
  const canvas = document.getElementById("runner-canvas");
  const renderer = new window.TempleRenderer3D(canvas);
  const track = new window.TempleTrack();

  const el = {
    hud: document.getElementById("hud"),
    coins: document.getElementById("hud-coins"),
    gems: document.getElementById("hud-gems"),
    dist: document.getElementById("hud-distance"),
    score: document.getElementById("hud-score"),
    mult: document.getElementById("hud-mult"),
    voicePill: document.getElementById("hud-voice"),
    fingerDot: document.getElementById("finger-dot"),
    fingerToast: document.getElementById("finger-toast"),
    camHud: document.getElementById("cam-hud"),
    camStatus: document.getElementById("cam-status"),
    handVideo: document.getElementById("hand-video"),
    handPreview: document.getElementById("hand-preview"),
    puBadges: document.getElementById("hud-powerups"),
    turnHint: document.getElementById("turn-hint"),
    stumbleVig: document.getElementById("stumble-vignette"),
    menuOverlay: document.getElementById("menu-overlay"),
    menuBest: document.getElementById("menu-best"),
    menuBank: document.getElementById("menu-bank"),
    menuGems: document.getElementById("menu-gems"),
    settingsOverlay: document.getElementById("settings-overlay"),
    setControlMode: document.getElementById("set-control-mode"),
    setFingerMode: document.getElementById("set-finger-mode"),
    setSensitivity: document.getElementById("set-sensitivity"),
    lblSens: document.getElementById("lbl-sens"),
    setGfxQuality: document.getElementById("set-gfx-quality"),
    voiceSupportNote: document.getElementById("voice-support-note"),
    charsOverlay: document.getElementById("characters-overlay"),
    charsBank: document.getElementById("chars-bank"),
    charsGems: document.getElementById("chars-gems"),
    charsGrid: document.getElementById("chars-grid"),
    upgradesOverlay: document.getElementById("upgrades-overlay"),
    upgBank: document.getElementById("upg-bank"),
    upgradesGrid: document.getElementById("upgrades-grid"),
    missionsOverlay: document.getElementById("missions-overlay"),
    missionsList: document.getElementById("missions-list"),
    boardOverlay: document.getElementById("leaderboard-overlay"),
    boardList: document.getElementById("leaderboard-list"),
    pauseOverlay: document.getElementById("pause-overlay"),
    pauseScore: document.getElementById("pause-score"),
    pauseDist: document.getElementById("pause-dist"),
    pauseCoins: document.getElementById("pause-coins"),
    pauseGems: document.getElementById("pause-gems"),
    goOverlay: document.getElementById("gameover-overlay"),
    deathReason: document.getElementById("death-reason"),
    goScore: document.getElementById("go-score"),
    goDist: document.getElementById("go-dist"),
    goCoins: document.getElementById("go-coins"),
    goBest: document.getElementById("go-best"),
    goGemsLine: document.getElementById("go-gems-line"),
    newRecordBadge: document.getElementById("new-record-badge"),
    btnMute: document.getElementById("btn-mute"),
  };

  let mode = "menu"; // "menu" | "playing" | "paused" | "falling" | "gameover"
  let settingsReturnTarget = "menu";
  let run = null;
  let queuedTurn = null;
  let turnBufferTimer = 0;
  let jumpBufferTimer = 0;
  let fallingReason = "";
  let fallingTimer = 0;

  // --- Low-Latency Voice Engine (Result-Index Deduplicated + Phonetic Aliases) ---
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let voiceActive = false;
  let voiceRestartTimer = null;
  let processedWordsByResult = {};
  let lastVoiceActionAt = 0;

  function matchVoiceWord(rawWord) {
    const w = rawWord.toLowerCase().replace(/[^a-z]/g, "");
    if (!w) return null;
    if (w === "up" || w === "jump" || w === "hop" || w === "cup" || w === "op" || w === "app" || w === "top") return "up";
    if (w === "down" || w === "lay" || w === "lie" || w === "duck" || w === "slide" || w === "low" || w === "done" || w === "town") return "down";
    if (w === "left" || w === "let" || w === "lift") return "left";
    if (w === "right" || w === "write" || w === "ride" || w === "white" || w === "light" || w === "alright") return "right";
    if (w === "pause" || w === "stop") return "pause";
    return null;
  }

  function stopVoiceEngine() {
    voiceActive = false;
    clearTimeout(voiceRestartTimer);
    processedWordsByResult = {};
    if (recognition) {
      try { recognition.onend = null; recognition.stop(); } catch (_) {}
      recognition = null;
    }
    el.voicePill.classList.add("hidden");
  }

  function startVoiceEngine() {
    if (!SpeechRec) {
      el.voicePill.textContent = "🎙 VOICE UNSUPPORTED (Use Chrome/Safari)";
      el.voicePill.classList.remove("hidden");
      return;
    }
    if (voiceActive) return;

    voiceActive = true;
    processedWordsByResult = {};
    el.voicePill.textContent = '🎙 VOICE READY — Say "UP", "DOWN", "LEFT", "RIGHT"';
    el.voicePill.classList.remove("hidden", "heard");

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.maxAlternatives = 3;

    rec.onresult = (event) => {
      const idx = event.resultIndex ?? (event.results.length - 1);
      const res = event.results[idx];
      if (!res || !res[0]) return;

      const primary = res[0].transcript.trim().toLowerCase();
      const primaryTokens = primary.split(/\s+/).filter(Boolean);
      const prevCount = processedWordsByResult[idx] || 0;

      // Scan newly spoken word indices across up to 3 speech alternatives
      let matchedCmd = null;
      if (primaryTokens.length > prevCount) {
        for (let tIdx = prevCount; tIdx < primaryTokens.length; tIdx++) {
          for (let alt = 0; alt < res.length; alt++) {
            const altTokens = res[alt].transcript.trim().toLowerCase().split(/\s+/).filter(Boolean);
            const candidate = altTokens[tIdx] || altTokens[altTokens.length - 1];
            const m = candidate ? matchVoiceWord(candidate) : null;
            if (m) {
              matchedCmd = m;
              break;
            }
          }
        }
        processedWordsByResult[idx] = primaryTokens.length;
      }

      if (res.isFinal) {
        delete processedWordsByResult[idx];
      }

      const now = performance.now();
      if (matchedCmd && now - lastVoiceActionAt > 260) {
        lastVoiceActionAt = now;
        el.voicePill.textContent = `🎙 HEARD: "${primary}" → ${matchedCmd.toUpperCase()}`;
        el.voicePill.classList.add("heard");
        setTimeout(() => el.voicePill.classList.remove("heard"), 400);

        if (mode === "playing") {
          if (matchedCmd === "up") triggerJump();
          else if (matchedCmd === "down") triggerSlide();
          else if (matchedCmd === "left") handleLeftOrRight("left");
          else if (matchedCmd === "right") handleLeftOrRight("right");
          else if (matchedCmd === "pause") pauseRun();
        }
      } else if (primary) {
        el.voicePill.textContent = `🎙 LISTENING: "${primary.slice(-26)}"`;
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        el.voicePill.textContent = "🎙 MIC BLOCKED — Allow Mic in Browser";
        voiceActive = false;
      }
    };

    rec.onend = () => {
      processedWordsByResult = {};
      if (voiceActive && (save.settings.controlMode === "voice" || save.settings.controlMode === "all")) {
        clearTimeout(voiceRestartTimer);
        voiceRestartTimer = setTimeout(() => {
          if (voiceActive) {
            try { rec.start(); } catch (_) {}
          }
        }, 90);
      }
    };

    try {
      rec.start();
      recognition = rec;
    } catch (_) {
      voiceActive = false;
    }
  }

  const handTracker = new window.HandCameraTracker(
    el.handVideo,
    el.handPreview,
    (cmd) => {
      if (mode !== "playing") return;
      if (cmd === "up") triggerJump();
      else if (cmd === "down") triggerSlide();
      else if (cmd === "left") handleLeftOrRight("left");
      else if (cmd === "right") handleLeftOrRight("right");
      showFingerFeedback(null, null, `HAND: ${cmd.toUpperCase()}`);
    },
    (statusText) => {
      el.camStatus.textContent = statusText;
    }
  );

  el.camHud.title = "Click to recalibrate camera sensor";
  el.camHud.addEventListener("click", () => {
    handTracker.prevGray = null;
    handTracker.hasLock = false;
    handTracker.lastZoneY = "mid";
    el.camStatus.textContent = "📷 Recalibrated — Show hand!";
  });

  function syncSettingsToEngine() {
    renderer.highQuality = save.settings.gfxQuality === "high";
    handTracker.sensitivity = save.settings.sensitivity || 1.2;
    const cm = save.settings.controlMode;

    document.querySelectorAll(".mode-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === cm);
    });

    const wantVoice = cm === "voice" || cm === "all";
    const wantCam = cm === "camera" || cm === "all";

    if (wantVoice && mode === "playing") startVoiceEngine();
    else stopVoiceEngine();

    if (wantCam && mode === "playing") {
      el.camHud.classList.remove("hidden");
      handTracker.start();
    } else {
      el.camHud.classList.add("hidden");
      handTracker.stop();
    }
  }

  function resetRunState() {
    track.reset();
    const firstSeg = track.segments[0];
    run = {
      seg: firstSeg,
      segZ: 2.0,
      lane: 0,
      laneX: 0,
      y: 0,
      vy: 0,
      grounded: true,
      sliding: false,
      slideBlend: 0,
      slideTimer: 0,
      // Gentle start at 10.0 m/s, ramping smoothly over time
      speed: 10.0,
      distance: 0,
      score: 0,
      coins: 0,
      gems: 0,
      turns: 0,
      yaw: 0,
      targetYaw: 0,
      roll: 0,
      runPhase: 0,
      stumbleTimer: 0,
      shakeTimer: 0,
      magnetTimer: 0,
      shieldTimer: 0,
      boostTimer: 0,
      timeSec: 0,
    };
    queuedTurn = null;
    turnBufferTimer = 0;
    jumpBufferTimer = 0;
    fallingTimer = 0;
    if (typeof hudCache !== "undefined") {
      hudCache.coins = -1;
      hudCache.gems = -1;
      hudCache.dist = -1;
      hudCache.score = -1;
      hudCache.mult = "";
      hudCache.badgesHtml = "";
      hudCache.turnHint = "";
      hudCache.stumbleShown = false;
    }
    if (typeof resetPointerState === "function") resetPointerState();
  }

  function startRun() {
    audio.init();
    resetRunState();
    mode = "playing";
    el.menuOverlay.classList.add("hidden");
    el.settingsOverlay.classList.add("hidden");
    el.charsOverlay.classList.add("hidden");
    el.upgradesOverlay.classList.add("hidden");
    el.missionsOverlay.classList.add("hidden");
    el.boardOverlay.classList.add("hidden");
    el.pauseOverlay.classList.add("hidden");
    el.goOverlay.classList.add("hidden");
    el.hud.classList.remove("hidden");
    syncSettingsToEngine();
    requestTrackpadLock();
  }

  function pauseRun() {
    if (mode !== "playing") return;
    mode = "paused";
    releaseTrackpadLock();
    resetPointerState();
    el.fingerDot.classList.add("hidden");
    el.pauseScore.textContent = Math.floor(run.score).toLocaleString();
    el.pauseDist.textContent = `${Math.floor(run.distance)} m`;
    el.pauseCoins.textContent = run.coins;
    el.pauseGems.textContent = run.gems;
    el.pauseOverlay.classList.remove("hidden");
  }

  function beginFallDeath(reason) {
    if (mode !== "playing") return;
    mode = "falling";
    fallingReason = reason;
    fallingTimer = 0.65;
    run.vy = -3.5;
    audio.playStumble();
  }

  function animateCounter(elm, target, suffix = "") {
    const start = performance.now();
    const dur = 520;
    function step(now) {
      const p = Math.min(1, (now - start) / dur);
      const val = Math.floor(target * (1 - Math.pow(1 - p, 3)));
      elm.textContent = `${val.toLocaleString()}${suffix}`;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function endRun(reason) {
    if (mode !== "playing" && mode !== "falling") return;
    mode = "gameover";
    releaseTrackpadLock();
    resetPointerState();
    audio.playCrash();
    el.fingerDot.classList.add("hidden");

    const finalScore = Math.floor(run.score);
    const finalDist = Math.floor(run.distance);
    const isNewRecord = finalScore > save.bestScore;
    if (isNewRecord) save.bestScore = finalScore;
    save.bankCoins += run.coins;
    save.bankGems += run.gems;

    save.missionStats.bestDist = Math.max(save.missionStats.bestDist, finalDist);
    save.missionStats.totalCoins += run.coins;
    save.missionStats.totalGems += run.gems;
    save.missionStats.totalTurns += run.turns;

    save.leaderboard.push({
      score: finalScore,
      distance: finalDist,
      coins: run.coins,
      gems: run.gems,
      skin: (SKINS[save.activeSkin] || SKINS.explorer).name,
    });
    save.leaderboard.sort((a, b) => b.score - a.score);
    save.leaderboard = save.leaderboard.slice(0, 8);
    writeSave(save);

    el.hud.classList.add("hidden");
    el.stumbleVig.classList.add("hidden");
    el.turnHint.classList.add("hidden");
    el.deathReason.textContent = reason;

    animateCounter(el.goScore, finalScore);
    animateCounter(el.goDist, finalDist, " m");
    el.goCoins.textContent = `+${run.coins}`;
    el.goBest.textContent = save.bestScore.toLocaleString();
    el.goGemsLine.textContent = `💎 +${run.gems} Gems Collected`;
    el.goGemsLine.classList.toggle("hidden", run.gems === 0);
    el.newRecordBadge.classList.toggle("hidden", !isNewRecord);
    el.goOverlay.classList.remove("hidden");
  }

  function segLocalToWorld(seg, laneX, localZ) {
    const fwd = [[0, -1], [1, 0], [0, 1], [-1, 0]][seg.dirIndex];
    const rgt = [[1, 0], [0, 1], [-1, 0], [0, -1]][seg.dirIndex];
    return {
      x: seg.originX + fwd[0] * localZ + rgt[0] * laneX,
      z: seg.originZ + fwd[1] * localZ + rgt[1] * laneX,
    };
  }

  function handleLeftOrRight(dirStr) {
    if (mode !== "playing") return;
    const seg = run.seg;
    const isCorner = seg.type === "turn_left" || seg.type === "turn_right" || seg.type === "t_junction";
    const nearCorner = isCorner || (seg.nextSeg && (seg.nextSeg.type === "turn_left" || seg.nextSeg.type === "turn_right" || seg.nextSeg.type === "t_junction") && run.segZ > seg.length - 4.5);

    if (isCorner && run.segZ >= 0.35) {
      if (tryExecuteTurn(seg, dirStr)) return;
    } else if (nearCorner) {
      queuedTurn = dirStr;
      turnBufferTimer = 0.50;
      return;
    }

    const delta = dirStr === "left" ? -1 : 1;
    const nextLane = Math.max(-1, Math.min(1, run.lane + delta));
    if (nextLane !== run.lane) {
      run.lane = nextLane;
      run.roll = dirStr === "left" ? 0.28 : -0.28;
    }
  }

  function tryExecuteTurn(cornerSeg, dirStr) {
    const valid =
      (cornerSeg.type === "turn_left" && dirStr === "left") ||
      (cornerSeg.type === "turn_right" && dirStr === "right") ||
      cornerSeg.type === "t_junction";
    if (!valid) return false;

    const nextSeg = track.commitTurn(cornerSeg, dirStr);
    if (!nextSeg) return false;

    audio.playTurn();
    run.seg = nextSeg;
    run.segZ = 0.35;
    run.lane = 0;
    run.laneX = 0;
    run.turns += 1;
    run.targetYaw += dirStr === "left" ? Math.PI / 2 : -Math.PI / 2;
    run.roll = dirStr === "left" ? 0.34 : -0.34;
    queuedTurn = null;
    turnBufferTimer = 0;
    track.ensureAhead(run.seg);
    return true;
  }

  function triggerJump() {
    if (mode !== "playing") return;
    if (run.grounded) {
      run.vy = 11.5;
      run.grounded = false;
      run.sliding = false;
      run.slideTimer = 0;
      jumpBufferTimer = 0;
      audio.playJump();
    } else {
      jumpBufferTimer = 0.16;
    }
  }

  function triggerSlide() {
    if (mode !== "playing") return;
    if (!run.grounded) {
      run.vy = Math.min(run.vy, -17.0);
    }
    run.sliding = true;
    run.slideTimer = 0.92;
    audio.playSlide();
  }

  function triggerStumble(worldX, worldZ) {
    if (run.shieldTimer > 0) {
      run.shieldTimer = 0;
      renderer.spawnParticles(worldX, 1.1, worldZ, [0.22, 0.95, 0.75], 16);
      audio.playPowerup();
      return;
    }
    if (run.stumbleTimer > 0) {
      endRun("CAUGHT BY THE SHADOW GUARDIAN");
      return;
    }
    run.stumbleTimer = run.distance < 150 ? 3.5 : 5.0;
    run.shakeTimer = 0.35;
    run.speed = Math.max(9.8, run.speed - 1.6);
    audio.playStumble();
  }

  function updateRun(dt) {
    run.timeSec += dt;
    if (turnBufferTimer > 0) {
      turnBufferTimer -= dt;
      if (turnBufferTimer <= 0) queuedTurn = null;
    }
    if (jumpBufferTimer > 0) {
      jumpBufferTimer -= dt;
      if (run.grounded) triggerJump();
    }

    // Gentle progressive speed escalation (+0.11 m/s per second up to 25 m/s)
    const boostMult = run.boostTimer > 0 ? 1.65 : 1.0;
    run.speed = Math.min(25.0, run.speed + dt * 0.11);
    const activeSpeed = run.speed * boostMult;

    run.segZ += activeSpeed * dt;
    run.distance += activeSpeed * dt;
    const mult = 1.0 + save.upgrades.multiplier * 0.5 + (run.boostTimer > 0 ? 1.0 : 0);
    run.score += activeSpeed * dt * 10 * mult;

    if (run.stumbleTimer > 0) run.stumbleTimer = Math.max(0, run.stumbleTimer - dt);
    if (run.shakeTimer > 0) run.shakeTimer = Math.max(0, run.shakeTimer - dt);
    if (run.magnetTimer > 0) run.magnetTimer = Math.max(0, run.magnetTimer - dt);
    if (run.shieldTimer > 0) run.shieldTimer = Math.max(0, run.shieldTimer - dt);
    if (run.boostTimer > 0) run.boostTimer = Math.max(0, run.boostTimer - dt);

    const targetX = run.lane * 1.45;
    run.laneX += (targetX - run.laneX) * Math.min(1, dt * 18);
    run.yaw += (run.targetYaw - run.yaw) * Math.min(1, dt * 14);
    run.roll *= Math.pow(0.012, dt);

    if (run.sliding) {
      run.slideTimer -= dt;
      if (run.slideTimer <= 0) run.sliding = false;
    }
    run.slideBlend += ((run.sliding ? 1.0 : 0.0) - run.slideBlend) * Math.min(1, dt * 18);

    if (!run.grounded) {
      run.y += run.vy * dt;
      run.vy -= 30.0 * dt;
      if (run.y <= 0) {
        run.y = 0;
        run.vy = 0;
        run.grounded = true;
        if (jumpBufferTimer > 0) triggerJump();
      }
    }

    run.runPhase += dt * activeSpeed * 1.12;
    audio.tickMusic(activeSpeed, true);
    audio.playFootstep(activeSpeed, run.grounded, run.sliding);

    const seg = run.seg;
    if (queuedTurn && (seg.type === "turn_left" || seg.type === "turn_right" || seg.type === "t_junction")) {
      tryExecuteTurn(seg, queuedTurn);
    }

    // Animate collapsing pathway slabs & check fall
    if (seg.type === "collapsing" && run.segZ > 4.0) {
      seg.collapseAmount = Math.min(5.5, seg.collapseAmount + dt * 3.8);
      if (run.segZ > 5.2 && run.segZ < 14.8 && run.lane !== seg.collapseSafeLane && run.y < 0.35 && run.boostTimer <= 0) {
        if (run.shieldTimer > 0) {
          run.shieldTimer = 0;
          run.vy = 9.0;
          run.grounded = false;
          audio.playPowerup();
        } else {
          beginFallDeath("COLLAPSING PATHWAY GAVE WAY");
          return;
        }
      }
    }

    if (run.segZ >= run.seg.length) {
      const cur = run.seg;
      if (cur.type === "turn_left" || cur.type === "turn_right" || cur.type === "t_junction") {
        if (run.shieldTimer > 0 || run.boostTimer > 0) {
          const autoDir = cur.leftBranch ? "left" : "right";
          tryExecuteTurn(cur, autoDir);
        } else {
          beginFallDeath("FELL INTO THE TEMPLE ABYSS");
          return;
        }
      } else if (cur.nextSeg) {
        run.segZ -= cur.length;
        run.seg = cur.nextSeg;
        track.ensureAhead(run.seg);
      }
    }

    const curSeg = run.seg;
    const playerWorld = segLocalToWorld(curSeg, run.laneX, run.segZ);

    if (run.grounded && Math.random() < (run.sliding ? 0.55 : 0.20)) {
      renderer.spawnParticles(playerWorld.x, 0.12, playerWorld.z, [0.58, 0.46, 0.34], 1);
    }

    if (curSeg.type === "gap" && run.segZ > curSeg.gapStart + 0.35 && run.segZ < curSeg.gapEnd - 0.35) {
      if (run.y < 0.35 && run.boostTimer <= 0) {
        if (run.shieldTimer > 0) {
          run.shieldTimer = 0;
          run.vy = 9.0;
          run.grounded = false;
          audio.playPowerup();
        } else {
          beginFallDeath("FELL INTO A SUNKEN CHASM");
          return;
        }
      }
    }

    if (curSeg.type === "narrow_bridge" && Math.abs(run.laneX) > 1.15 && run.y < 0.3 && run.boostTimer <= 0) {
      beginFallDeath("SLIPPED OFF THE NARROW BRIDGE");
      return;
    }

    // Obstacles (including rock & swinging pendulum blade!)
    for (const ob of curSeg.obstacles) {
      if (ob.hit) continue;
      if (ob.kind === "swing_blade") {
        const swingAngle = Math.sin(run.timeSec * 2.8 + ob.phase) * 0.95;
        const bladeX = Math.sin(swingAngle) * 1.95;
        const bladeY = 3.2 - Math.cos(swingAngle) * 2.05;
        if (Math.abs(run.segZ - ob.localZ) < 0.55 && Math.abs(run.laneX - bladeX) < 0.80 && !run.sliding && run.y < bladeY + 0.35) {
          ob.hit = true;
          if (run.boostTimer > 0) {
            renderer.spawnParticles(playerWorld.x, 1.2, playerWorld.z, [1.0, 0.7, 0.2], 12);
          } else {
            triggerStumble(playerWorld.x, playerWorld.z);
          }
        }
        continue;
      }

      if (Math.abs(run.segZ - ob.localZ) < 0.55 && Math.abs(run.laneX - ob.lane * 1.45) < 0.85) {
        if (run.boostTimer > 0) {
          ob.hit = true;
          renderer.spawnParticles(playerWorld.x, 1.0, playerWorld.z, [1.0, 0.7, 0.2], 12);
          continue;
        }
        if (ob.kind === "low_log" || ob.kind === "fire_totem") {
          if (run.y < 0.82) {
            ob.hit = true;
            triggerStumble(playerWorld.x, playerWorld.z);
          }
        } else if (ob.kind === "high_arch") {
          if (!run.sliding && run.y < 0.9) {
            ob.hit = true;
            triggerStumble(playerWorld.x, playerWorld.z);
          }
        } else if (ob.kind === "pillar" || ob.kind === "rock") {
          ob.hit = true;
          if (run.shieldTimer > 0) {
            run.shieldTimer = 0;
            renderer.spawnParticles(playerWorld.x, 1.1, playerWorld.z, [0.22, 0.95, 0.75], 16);
          } else {
            endRun(ob.kind === "rock" ? "CRUSHED BY AN ANCIENT BOULDER" : "SMASHED INTO A TEMPLE PILLAR");
            return;
          }
        }
      }
    }

    // Coins & Gems
    const magnetRange = run.magnetTimer > 0 ? 4.5 : 0.95;
    for (const c of curSeg.coins) {
      if (c.collected) continue;
      if (Math.abs(run.segZ - c.localZ) < (run.magnetTimer > 0 ? 2.5 : 0.85) && Math.abs(run.laneX - c.lane * 1.45) < magnetRange && (run.magnetTimer > 0 || Math.abs(run.y - c.yOffset) < 1.15)) {
        c.collected = true;
        run.coins += 1;
        run.score += 25 * mult;
        audio.playCoin();
        const cp = segLocalToWorld(curSeg, c.lane * 1.45, c.localZ);
        renderer.spawnParticles(cp.x, 0.9 + c.yOffset, cp.z, [1.0, 0.85, 0.25], 6);
      }
    }

    for (const g of curSeg.gems) {
      if (g.collected) continue;
      if (Math.abs(run.segZ - g.localZ) < 1.0 && Math.abs(run.laneX - g.lane * 1.45) < magnetRange && Math.abs(run.y - g.yOffset) < 1.35) {
        g.collected = true;
        run.gems += 1;
        run.score += 150 * mult;
        audio.playPowerup();
        const gp = segLocalToWorld(curSeg, g.lane * 1.45, g.localZ);
        renderer.spawnParticles(gp.x, 1.0 + g.yOffset, gp.z, [0.20, 0.95, 0.88], 14);
      }
    }

    for (const pu of curSeg.powerups) {
      if (pu.collected) continue;
      if (Math.abs(run.segZ - pu.localZ) < 0.95 && Math.abs(run.laneX - pu.lane * 1.45) < 0.95) {
        pu.collected = true;
        audio.playPowerup();
        if (pu.kind === "magnet") run.magnetTimer = 8.0 + save.upgrades.magnet * 2.5;
        if (pu.kind === "shield") run.shieldTimer = 12.0 + save.upgrades.shield * 3.0;
        if (pu.kind === "boost") run.boostTimer = 4.0 + save.upgrades.boost * 1.0;
        const pp = segLocalToWorld(curSeg, pu.lane * 1.45, pu.localZ);
        renderer.spawnParticles(pp.x, 1.1, pp.z, [0.3, 0.95, 0.75], 14);
      }
    }

    const upcoming = curSeg.type === "turn_left" || curSeg.type === "turn_right" || curSeg.type === "t_junction"
      ? curSeg
      : (curSeg.nextSeg && (curSeg.nextSeg.type === "turn_left" || curSeg.nextSeg.type === "turn_right" || curSeg.nextSeg.type === "t_junction") && run.segZ > curSeg.length - 6.5)
        ? curSeg.nextSeg
        : null;
    const nextHintText = !upcoming ? "" :
      upcoming.type === "turn_left" ? "◄ TURN LEFT" :
      upcoming.type === "turn_right" ? "TURN RIGHT ►" :
      "◄ CHOOSE LEFT OR RIGHT ►";
    if (nextHintText !== hudCache.turnHint) {
      hudCache.turnHint = nextHintText;
      if (nextHintText) {
        el.turnHint.textContent = nextHintText;
        el.turnHint.classList.remove("hidden");
      } else {
        el.turnHint.classList.add("hidden");
      }
    }

    const stumbleShown = run.stumbleTimer > 0;
    if (stumbleShown !== hudCache.stumbleShown) {
      hudCache.stumbleShown = stumbleShown;
      el.stumbleVig.classList.toggle("hidden", !stumbleShown);
    }

    if (run.coins !== hudCache.coins) {
      hudCache.coins = run.coins;
      el.coins.textContent = run.coins;
    }
    if (run.gems !== hudCache.gems) {
      hudCache.gems = run.gems;
      el.gems.textContent = run.gems;
    }
    const distInt = Math.floor(run.distance);
    if (distInt !== hudCache.dist) {
      hudCache.dist = distInt;
      el.dist.textContent = `${distInt} m`;
    }
    const scoreInt = Math.floor(run.score);
    if (scoreInt !== hudCache.score) {
      hudCache.score = scoreInt;
      el.score.textContent = scoreInt.toLocaleString();
    }
    const multStr = `${mult.toFixed(1)}x`;
    if (multStr !== hudCache.mult) {
      hudCache.mult = multStr;
      el.mult.textContent = multStr;
    }

    const badges = [];
    if (run.magnetTimer > 0) badges.push(`<div class="pu-badge magnet">🧲 MAGNET ${run.magnetTimer.toFixed(1)}s</div>`);
    if (run.shieldTimer > 0) badges.push(`<div class="pu-badge shield">🛡 SHIELD ${run.shieldTimer.toFixed(1)}s</div>`);
    if (run.boostTimer > 0) badges.push(`<div class="pu-badge boost">🔥 SUNFIRE BOOST ${run.boostTimer.toFixed(1)}s</div>`);
    const badgesHtml = badges.join("");
    if (badgesHtml !== hudCache.badgesHtml) {
      hudCache.badgesHtml = badgesHtml;
      el.puBadges.innerHTML = badgesHtml;
    }
  }

  function renderFrame() {
    if (!run) resetRunState();
    const curSeg = run.seg;
    const pw2d = segLocalToWorld(curSeg, run.laneX, run.segZ);
    const playerWorld = {
      x: pw2d.x,
      y: run.y,
      z: pw2d.z,
      yaw: run.yaw,
      roll: run.roll,
      slideBlend: run.slideBlend,
      grounded: run.grounded,
      runPhase: run.runPhase,
      falling: mode === "falling",
    };

    const chaseClose = run.stumbleTimer > 0 || run.timeSec < 3.5;
    const guardianDist = mode === "gameover" ? 1.25 : chaseClose ? 2.05 : 3.55;
    const guardianWorld = {
      visible: mode !== "falling",
      x: pw2d.x + Math.sin(run.yaw) * guardianDist,
      y: 0,
      z: pw2d.z + Math.cos(run.yaw) * guardianDist,
      yaw: run.yaw,
      packSpread: chaseClose || mode === "menu" ? 1 : 0,
    };

    const shakeX = run.shakeTimer > 0 ? (Math.random() - 0.5) * 0.25 : 0;
    const shakeY = run.shakeTimer > 0 ? (Math.random() - 0.5) * 0.22 : 0;
    const camBack = 4.65;
    let camPos;
    let camTarget;
    if (mode === "menu") {
      // Main Menu frames the 3D Explorer prominently right in the center!
      const sway = Math.sin(run.timeSec * 0.6) * 1.1;
      camPos = [pw2d.x + sway, 2.05, pw2d.z - 4.0];
      camTarget = [pw2d.x, 1.08, pw2d.z + 0.5];
    } else {
      camPos = [
        pw2d.x + Math.sin(run.yaw) * camBack + shakeX,
        2.85 + Math.max(-1.0, run.y * 0.55) + shakeY,
        pw2d.z + Math.cos(run.yaw) * camBack,
      ];
      camTarget = [
        pw2d.x - Math.sin(run.yaw) * 6.5,
        1.25 + run.y * 0.45,
        pw2d.z - Math.cos(run.yaw) * 6.5,
      ];
    }

    renderer.renderScene({
      camPos,
      camTarget,
      fovDeg: run.boostTimer > 0 ? 78 : 66,
      segments: track.getAllRenderableSegments(),
      playerWorld,
      guardianWorld,
      skinPalette: SKINS[save.activeSkin] || SKINS.explorer,
      timeSec: run.timeSec,
      shieldActive: run.shieldTimer > 0,
      boostActive: run.boostTimer > 0,
      showMenuCenter: mode === "menu",
    });
  }

  const hudCache = {
    coins: -1,
    gems: -1,
    dist: -1,
    score: -1,
    mult: "",
    badgesHtml: "",
    turnHint: "",
    stumbleShown: false,
  };

  // --- Strong, Zero-Decay Finger, Touch & Trackpad Sensor (With Pointer Lock Support) ---
  let pointerActive = false;
  let activeTouchId = null;
  let lastInputWasTouch = false;
  let anchorX = 0;
  let anchorY = 0;
  let prevHoverX = null;
  let prevHoverY = null;
  let pendingDX = 0;
  let pendingDY = 0;
  let lastMoveAt = 0;
  let lastXGestureAt = 0;
  let lastYGestureAt = 0;
  let toastTimer = null;

  function requestTrackpadLock() {
    if (lastInputWasTouch || mode !== "playing") return;
    const cm = save.settings.controlMode;
    if (cm !== "touch" && cm !== "all") return;
    if (document.pointerLockElement === canvas || !canvas.requestPointerLock) return;
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (_) {}
  }

  function releaseTrackpadLock() {
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
  }

  function resetPointerState() {
    pointerActive = false;
    activeTouchId = null;
    pendingDX = 0;
    pendingDY = 0;
    prevHoverX = null;
    prevHoverY = null;
  }

  function showFingerFeedback(x, y, label) {
    if (x != null && y != null && document.pointerLockElement !== canvas) {
      el.fingerDot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      el.fingerDot.classList.remove("hidden");
    } else if (document.pointerLockElement === canvas) {
      el.fingerDot.classList.add("hidden");
    }
    if (label) {
      el.fingerToast.textContent = `👆 ${label}`;
      el.fingerToast.classList.remove("hidden");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.fingerToast.classList.add("hidden"), 420);
    }
  }

  function fireFingerAction(action, x, y) {
    const now = performance.now();
    if (action === "left" || action === "right") {
      lastXGestureAt = now;
      pendingDX = 0;
      pendingDY *= 0.25;
      handleLeftOrRight(action);
      showFingerFeedback(x, y, action === "left" ? "LEFT" : "RIGHT");
    } else if (action === "up" || action === "down") {
      lastYGestureAt = now;
      pendingDY = 0;
      pendingDX *= 0.25;
      if (action === "up") {
        triggerJump();
        showFingerFeedback(x, y, "JUMP");
      } else {
        triggerSlide();
        showFingerFeedback(x, y, "SLIDE");
      }
    }
  }

  function canFireAxis(axis, now) {
    if (axis === "x") {
      return now - lastXGestureAt > 130 && now - lastYGestureAt > 40;
    }
    return now - lastYGestureAt > 130 && now - lastXGestureAt > 40;
  }

  function onFingerDown(x, y, isTouch = false) {
    if (mode !== "playing" || save.settings.controlMode === "voice") return;
    lastInputWasTouch = isTouch;
    pointerActive = true;
    anchorX = x;
    anchorY = y;
    pendingDX = 0;
    pendingDY = 0;
    showFingerFeedback(x, y, null);
  }

  function onFingerMove(x, y, fromHover = false, relX = 0, relY = 0) {
    if (mode !== "playing" || save.settings.controlMode === "voice") return;
    const fMode = save.settings.fingerMode;
    const isLocked = document.pointerLockElement === canvas;
    if (fromHover && fMode === "instant_swipe" && !pointerActive && !isLocked) return;

    showFingerFeedback(x, y, null);
    const now = performance.now();
    const sens = save.settings.sensitivity || 1.0;
    const threshold = 26 / sens;

    if (fMode === "finger_follow") {
      const dx = isLocked ? relX : (relX || (prevHoverX != null ? x - prevHoverX : 0));
      const dy = isLocked ? relY : (relY || (prevHoverY != null ? y - prevHoverY : 0));
      prevHoverX = x;
      prevHoverY = y;

      if (now - lastMoveAt > 650) { pendingDX = 0; pendingDY = 0; }
      lastMoveAt = now;
      pendingDX += dx;
      pendingDY += dy;

      const seg = run.seg;
      const isCorner = seg.type === "turn_left" || seg.type === "turn_right" || seg.type === "t_junction";
      if ((isCorner || isLocked) && Math.abs(pendingDX) >= threshold && canFireAxis("x", now)) {
        fireFingerAction(pendingDX < 0 ? "left" : "right", x, y);
      } else if (!isCorner && !isLocked) {
        const normX = (x / Math.max(1, window.innerWidth)) * 2 - 1;
        const targetLane = normX < -0.22 ? -1 : normX > 0.22 ? 1 : 0;
        if (targetLane !== run.lane) {
          run.roll = targetLane < run.lane ? 0.28 : -0.28;
          run.lane = targetLane;
          showFingerFeedback(x, y, targetLane === -1 ? "LEFT" : targetLane === 1 ? "RIGHT" : "CENTER");
        }
      }
      if (Math.abs(pendingDY) >= threshold && canFireAxis("y", now)) {
        fireFingerAction(pendingDY < 0 ? "up" : "down", x, y);
      }
      return;
    }

    if (fromHover && (!pointerActive || isLocked)) {
      if (now - lastMoveAt > 650) {
        pendingDX = 0;
        pendingDY = 0;
        prevHoverX = x;
        prevHoverY = y;
      }
      lastMoveAt = now;

      const dx = isLocked ? relX : (relX !== 0 ? relX : (prevHoverX != null ? x - prevHoverX : 0));
      const dy = isLocked ? relY : (relY !== 0 ? relY : (prevHoverY != null ? y - prevHoverY : 0));
      prevHoverX = x;
      prevHoverY = y;

      pendingDX += dx;
      pendingDY += dy;

      if (Math.abs(pendingDX) >= threshold || Math.abs(pendingDY) >= threshold) {
        if (Math.abs(pendingDX) >= Math.abs(pendingDY)) {
          if (canFireAxis("x", now)) fireFingerAction(pendingDX < 0 ? "left" : "right", x, y);
        } else {
          if (canFireAxis("y", now)) fireFingerAction(pendingDY < 0 ? "up" : "down", x, y);
        }
      }
      return;
    }

    // Active drag (touchmove or mousedown drag)
    const stepDX = x - anchorX;
    const stepDY = y - anchorY;
    anchorX = x;
    anchorY = y;
    pendingDX += stepDX;
    pendingDY += stepDY;
    lastMoveAt = now;

    if (Math.abs(pendingDX) >= threshold || Math.abs(pendingDY) >= threshold) {
      if (Math.abs(pendingDX) >= Math.abs(pendingDY)) {
        if (canFireAxis("x", now)) fireFingerAction(pendingDX < 0 ? "left" : "right", x, y);
      } else {
        if (canFireAxis("y", now)) fireFingerAction(pendingDY < 0 ? "up" : "down", x, y);
      }
    }
  }

  function onFingerUp(x = anchorX, y = anchorY) {
    if (mode === "playing" && pointerActive) {
      const now = performance.now();
      const sens = save.settings.sensitivity || 1.0;
      const flickThreshold = 16 / sens;
      if (Math.abs(pendingDX) >= flickThreshold || Math.abs(pendingDY) >= flickThreshold) {
        if (Math.abs(pendingDX) >= Math.abs(pendingDY)) {
          if (canFireAxis("x", now)) fireFingerAction(pendingDX < 0 ? "left" : "right", x, y);
        } else {
          if (canFireAxis("y", now)) fireFingerAction(pendingDY < 0 ? "up" : "down", x, y);
        }
      }
    }
    pointerActive = false;
    pendingDX = 0;
    pendingDY = 0;
  }

  function findTouchById(touchList, id) {
    if (!touchList || touchList.length === 0) return null;
    if (id !== null) {
      for (let i = 0; i < touchList.length; i++) {
        if (touchList[i].identifier === id) return touchList[i];
      }
    }
    return null;
  }

  window.addEventListener("touchstart", (e) => {
    lastInputWasTouch = true;
    if (mode !== "playing" || e.target.closest("button") || e.target.closest("#cam-hud")) return;
    e.preventDefault();
    const t = e.changedTouches[0] || e.touches[0];
    if (!t) return;
    activeTouchId = t.identifier;
    onFingerDown(t.clientX, t.clientY, true);
  }, { passive: false });

  window.addEventListener("touchmove", (e) => {
    if (mode !== "playing") return;
    e.preventDefault();
    let t = findTouchById(e.changedTouches, activeTouchId) || findTouchById(e.touches, activeTouchId);
    if (!t && e.touches.length > 0) {
      t = e.touches[0];
      activeTouchId = t.identifier;
      anchorX = t.clientX;
      anchorY = t.clientY;
    }
    if (t) {
      if (!pointerActive) onFingerDown(t.clientX, t.clientY, true);
      onFingerMove(t.clientX, t.clientY, false);
    }
  }, { passive: false });

  window.addEventListener("touchend", (e) => {
    const ended = findTouchById(e.changedTouches, activeTouchId);
    if (ended || e.touches.length === 0) {
      onFingerUp(ended ? ended.clientX : anchorX, ended ? ended.clientY : anchorY);
      if (e.touches.length > 0) {
        const next = e.touches[0];
        activeTouchId = next.identifier;
        onFingerDown(next.clientX, next.clientY, true);
      } else {
        activeTouchId = null;
      }
    }
  }, { passive: true });

  window.addEventListener("touchcancel", () => {
    activeTouchId = null;
    onFingerUp();
  }, { passive: true });

  window.addEventListener("mousedown", (e) => {
    if (mode !== "playing" || e.target.closest("button") || e.target.closest("#cam-hud")) return;
    lastInputWasTouch = false;
    if (document.pointerLockElement !== canvas) requestTrackpadLock();
    onFingerDown(e.clientX, e.clientY, false);
  });

  window.addEventListener("mousemove", (e) => {
    if (pointerActive && (e.buttons & 1) === 0 && activeTouchId === null) {
      pointerActive = false;
      pendingDX = 0;
      pendingDY = 0;
    }
    onFingerMove(e.clientX, e.clientY, true, e.movementX || 0, e.movementY || 0);
  });

  window.addEventListener("mouseup", (e) => {
    if (activeTouchId === null) onFingerUp(e.clientX, e.clientY);
  });

  window.addEventListener("blur", resetPointerState);
  document.addEventListener("pointerlockchange", () => {
    pendingDX = 0;
    pendingDY = 0;
    prevHoverX = null;
    prevHoverY = null;
    if (document.pointerLockElement === canvas) {
      el.fingerDot.classList.add("hidden");
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) resetPointerState();
  });

  let wheelDX = 0;
  let wheelDY = 0;
  let lastWheelAt = 0;
  let lastWheelEventAt = 0;
  window.addEventListener("wheel", (e) => {
    if (mode !== "playing" || save.settings.controlMode === "voice") return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheelEventAt > 240) {
      wheelDX = 0;
      wheelDY = 0;
    }
    lastWheelEventAt = now;
    wheelDX += e.deltaX;
    wheelDY += e.deltaY;
    if (now - lastWheelAt < 165) return;
    if (Math.abs(wheelDX) >= 14 || Math.abs(wheelDY) >= 14) {
      lastWheelAt = now;
      if (Math.abs(wheelDX) >= Math.abs(wheelDY)) {
        fireFingerAction(wheelDX < 0 ? "left" : "right", e.clientX, e.clientY);
      } else {
        fireFingerAction(wheelDY < 0 ? "up" : "down", e.clientX, e.clientY);
      }
      wheelDX = 0;
      wheelDY = 0;
    }
  }, { passive: false });

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM") {
      const muted = audio.toggleMute();
      el.btnMute.textContent = muted ? "🔇" : "🔊";
    }
    if (mode === "gameover" && (e.code === "Space" || e.code === "KeyR")) {
      e.preventDefault();
      startRun();
      return;
    }
    if (e.code === "Escape" || e.code === "KeyP") {
      if (mode === "playing") pauseRun();
      else if (mode === "paused") {
        mode = "playing";
        el.pauseOverlay.classList.add("hidden");
        syncSettingsToEngine();
      }
      return;
    }
    if (mode !== "playing" || save.settings.controlMode === "voice") return;

    if (e.code === "KeyA" || e.code === "ArrowLeft") handleLeftOrRight("left");
    if (e.code === "KeyD" || e.code === "ArrowRight") handleLeftOrRight("right");
    if (e.code === "KeyW" || e.code === "ArrowUp" || e.code === "Space") { e.preventDefault(); triggerJump(); }
    if (e.code === "KeyS" || e.code === "ArrowDown") triggerSlide();
  });

  // --- Menu, Wallet & Modals ---
  function refreshWallet() {
    el.menuBest.textContent = save.bestScore.toLocaleString();
    el.menuBank.textContent = save.bankCoins.toLocaleString();
    el.menuGems.textContent = save.bankGems;
    el.charsBank.textContent = save.bankCoins.toLocaleString();
    el.charsGems.textContent = save.bankGems;
    el.upgBank.textContent = save.bankCoins.toLocaleString();
  }

  function renderCharacters() {
    refreshWallet();
    el.charsGrid.innerHTML = Object.entries(SKINS).map(([id, s]) => {
      const owned = save.unlockedSkins.includes(id);
      const equipped = save.activeSkin === id;
      const canBuy = save.bankCoins >= s.costCoins && save.bankGems >= s.costGems;
      const priceLabel = s.costGems > 0 ? `🪙 ${s.costCoins} + 💎 ${s.costGems}` : `🪙 ${s.costCoins}`;
      return `
        <div class="shop-card">
          <div>
            <h3>${s.name}</h3>
            <p>${equipped ? "Equipped Expedition Outfit" : owned ? "Unlocked" : "Ancient Civilization Attire"}</p>
          </div>
          <button class="${equipped ? "stone-btn" : "gold-btn"}" data-skin="${id}" ${!owned && !canBuy ? "disabled" : ""}>
            ${equipped ? "EQUIPPED" : owned ? "EQUIP" : `UNLOCK · ${priceLabel}`}
          </button>
        </div>`;
    }).join("");

    el.charsGrid.querySelectorAll("[data-skin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.skin;
        const s = SKINS[id];
        if (!save.unlockedSkins.includes(id)) {
          if (save.bankCoins < s.costCoins || save.bankGems < s.costGems) return;
          save.bankCoins -= s.costCoins;
          save.bankGems -= s.costGems;
          save.unlockedSkins.push(id);
        }
        save.activeSkin = id;
        writeSave(save);
        audio.playCoin();
        renderCharacters();
      });
    });
  }

  function renderUpgrades() {
    refreshWallet();
    const defs = [
      { key: "magnet", title: "Relic Magnet", desc: "+2.5s coin pull radius per level", baseCost: 50 },
      { key: "shield", title: "Jade Shield", desc: "+3.0s collision protection per level", baseCost: 75 },
      { key: "boost", title: "Sunfire Boost", desc: "+1.0s invincible sprint per level", baseCost: 100 },
      { key: "multiplier", title: "Score Multiplier", desc: "+0.5x permanent score multiplier", baseCost: 120 },
    ];
    el.upgradesGrid.innerHTML = defs.map((u) => {
      const lvl = save.upgrades[u.key] || 0;
      const maxed = lvl >= 5;
      const cost = u.baseCost * (lvl + 1);
      return `
        <div class="shop-card">
          <div>
            <h3>${u.title} (Lv.${lvl}/5)</h3>
            <p>${u.desc}</p>
          </div>
          <button class="gold-btn" data-upgrade="${u.key}" data-cost="${cost}" ${maxed || save.bankCoins < cost ? "disabled" : ""}>
            ${maxed ? "MAXED" : `UPGRADE · 🪙 ${cost}`}
          </button>
        </div>`;
    }).join("");

    el.upgradesGrid.querySelectorAll("[data-upgrade]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.upgrade;
        const cost = parseInt(btn.dataset.cost, 10);
        if (save.bankCoins >= cost && save.upgrades[key] < 5) {
          save.bankCoins -= cost;
          save.upgrades[key] += 1;
          writeSave(save);
          audio.playPowerup();
          renderUpgrades();
        }
      });
    });
  }

  function renderMissions() {
    el.missionsList.innerHTML = MISSION_DEFS.map((m) => {
      const val = save.missionStats[m.stat] || 0;
      const pct = Math.min(100, Math.round((val / m.target) * 100));
      const claimed = save.claimedMissions.includes(m.id);
      const ready = val >= m.target && !claimed;
      return `
        <div class="mission-row">
          <div style="flex:1">
            <strong style="color:var(--gold-bright)">${m.title}</strong>
            <div style="font-size:12px;color:var(--muted)">${m.desc} (${Math.min(val, m.target)}/${m.target})</div>
            <div class="mission-bar"><div class="mission-fill" style="width:${pct}%"></div></div>
          </div>
          <button class="${claimed ? "stone-btn" : "gold-btn"}" data-mission="${m.id}" ${!ready ? "disabled" : ""}>
            ${claimed ? "CLAIMED" : ready ? `CLAIM 🪙 ${m.rewardCoins}` : `🪙 ${m.rewardCoins}`}
          </button>
        </div>`;
    }).join("");

    el.missionsList.querySelectorAll("[data-mission]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = MISSION_DEFS.find((d) => d.id === btn.dataset.mission);
        if (!m || save.claimedMissions.includes(m.id)) return;
        if ((save.missionStats[m.stat] || 0) >= m.target) {
          save.claimedMissions.push(m.id);
          save.bankCoins += m.rewardCoins;
          writeSave(save);
          audio.playPowerup();
          refreshWallet();
          renderMissions();
        }
      });
    });
  }

  function renderLeaderboard() {
    if (!save.leaderboard.length) {
      el.boardList.innerHTML = `<div class="board-row"><span>No completed expeditions yet. Hit PLAY to set the first Temple Record!</span></div>`;
      return;
    }
    el.boardList.innerHTML = save.leaderboard.map((row, idx) => `
      <div class="board-row">
        <div><b style="color:var(--gold-bright)">#${idx + 1}</b> · ${row.skin}</div>
        <div><b>${row.score.toLocaleString()}</b> pts · ${row.distance} m · 🪙 ${row.coins} · 💎 ${row.gems || 0}</div>
      </div>`).join("");
  }

  function openSettings(returnTo) {
    releaseTrackpadLock();
    resetPointerState();
    settingsReturnTarget = returnTo;
    el.setControlMode.value = save.settings.controlMode;
    el.setFingerMode.value = save.settings.fingerMode;
    el.setSensitivity.value = save.settings.sensitivity;
    el.lblSens.textContent = `${save.settings.sensitivity}x`;
    el.setGfxQuality.value = save.settings.gfxQuality;
    el.voiceSupportNote.textContent = window.location.protocol === "file:"
      ? "⚠ Opened as file:// — Chrome/Safari may block Camera & Mic! Serve via http://127.0.0.1:8080."
      : SpeechRec
        ? 'Camera Hand & Voice Ready: Select your preferred mode above.'
        : 'Camera Hand Ready (Web Speech API unavailable in this browser; use Chrome/Safari for Voice).';

    el.menuOverlay.classList.add("hidden");
    el.pauseOverlay.classList.add("hidden");
    el.settingsOverlay.classList.remove("hidden");
  }

  function closeSettings() {
    save.settings.controlMode = el.setControlMode.value;
    save.settings.fingerMode = el.setFingerMode.value;
    save.settings.sensitivity = parseFloat(el.setSensitivity.value);
    save.settings.gfxQuality = el.setGfxQuality.value;
    writeSave(save);
    el.settingsOverlay.classList.add("hidden");
    if (settingsReturnTarget === "pause") {
      syncSettingsToEngine();
      el.pauseOverlay.classList.remove("hidden");
    } else if (settingsReturnTarget === "hud") {
      mode = "playing";
      syncSettingsToEngine();
      requestTrackpadLock();
    } else {
      syncSettingsToEngine();
      el.menuOverlay.classList.remove("hidden");
    }
  }

  el.setSensitivity.addEventListener("input", () => { el.lblSens.textContent = `${el.setSensitivity.value}x`; });
  document.getElementById("btn-open-settings").addEventListener("click", () => openSettings("menu"));
  document.getElementById("btn-pause-settings").addEventListener("click", () => openSettings("pause"));
  document.getElementById("btn-hud-settings").addEventListener("click", () => { if (mode === "playing") mode = "paused"; openSettings("hud"); });
  document.getElementById("btn-close-settings").addEventListener("click", closeSettings);

  document.getElementById("btn-open-chars").addEventListener("click", () => { renderCharacters(); el.menuOverlay.classList.add("hidden"); el.charsOverlay.classList.remove("hidden"); });
  document.getElementById("btn-close-chars").addEventListener("click", () => { el.charsOverlay.classList.add("hidden"); el.menuOverlay.classList.remove("hidden"); refreshWallet(); });

  document.getElementById("btn-open-upgrades").addEventListener("click", () => { renderUpgrades(); el.menuOverlay.classList.add("hidden"); el.upgradesOverlay.classList.remove("hidden"); });
  document.getElementById("btn-close-upgrades").addEventListener("click", () => { el.upgradesOverlay.classList.add("hidden"); el.menuOverlay.classList.remove("hidden"); refreshWallet(); });

  document.getElementById("btn-open-missions").addEventListener("click", () => { renderMissions(); el.menuOverlay.classList.add("hidden"); el.missionsOverlay.classList.remove("hidden"); });
  document.getElementById("btn-close-missions").addEventListener("click", () => { el.missionsOverlay.classList.add("hidden"); el.menuOverlay.classList.remove("hidden"); refreshWallet(); });

  document.getElementById("btn-open-board").addEventListener("click", () => { renderLeaderboard(); el.menuOverlay.classList.add("hidden"); el.boardOverlay.classList.remove("hidden"); });
  document.getElementById("btn-close-board").addEventListener("click", () => { el.boardOverlay.classList.add("hidden"); el.menuOverlay.classList.remove("hidden"); });

  document.querySelectorAll(".mode-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      save.settings.controlMode = btn.dataset.mode;
      writeSave(save);
      syncSettingsToEngine();
    });
  });

  document.getElementById("btn-play").addEventListener("click", startRun);
  document.getElementById("btn-retry").addEventListener("click", startRun);
  document.getElementById("btn-resume").addEventListener("click", () => { mode = "playing"; el.pauseOverlay.classList.add("hidden"); syncSettingsToEngine(); requestTrackpadLock(); });
  document.getElementById("btn-restart-pause").addEventListener("click", startRun);

  function returnToMainMenu() {
    mode = "menu";
    releaseTrackpadLock();
    resetPointerState();
    stopVoiceEngine();
    handTracker.stop();
    el.camHud.classList.add("hidden");
    el.pauseOverlay.classList.add("hidden");
    el.goOverlay.classList.add("hidden");
    el.hud.classList.add("hidden");
    refreshWallet();
    el.menuOverlay.classList.remove("hidden");
  }
  document.getElementById("btn-quit-menu").addEventListener("click", returnToMainMenu);
  document.getElementById("btn-go-menu").addEventListener("click", returnToMainMenu);
  document.getElementById("btn-pause").addEventListener("click", pauseRun);
  el.btnMute.addEventListener("click", () => { const muted = audio.toggleMute(); el.btnMute.textContent = muted ? "🔇" : "🔊"; });

  refreshWallet();
  resetRunState();
  syncSettingsToEngine();

  let lastTs = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    if (mode === "playing") {
      updateRun(dt);
    } else if (mode === "falling") {
      run.timeSec += dt;
      run.y += run.vy * dt;
      run.vy -= 26.0 * dt;
      fallingTimer -= dt;
      if (fallingTimer <= 0) {
        endRun(fallingReason);
      }
    } else if (mode === "menu" && run) {
      run.timeSec += dt;
      run.runPhase += dt * 9.5;
    }
    renderer.updateParticles(dt);
    renderFrame();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
