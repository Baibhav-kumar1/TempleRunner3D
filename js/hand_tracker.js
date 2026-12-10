/**
 * Hybrid AI + CV Webcam Hand & Finger Tracker
 * Primary: Google MediaPipe Hands (21-landmark real-time hand & fingertip skeleton,
 *          completely immune to face/shirt/lighting/background changes).
 * Fallback: Non-freezing 2-frame motion-centroid tracker while WASM loads or offline.
 */
const MP_HANDS_VERSION = "0.4.1675469240";
const MP_HANDS_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${MP_HANDS_VERSION}`;

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

class HandCameraTracker {
  constructor(videoEl, previewCanvas, onCommand, onStatus) {
    this.video = videoEl;
    this.preview = previewCanvas;
    this.pctx = previewCanvas.getContext("2d");
    this.onCommand = onCommand;
    this.onStatus = onStatus;

    // Fallback CV buffers (48x36)
    this.W = 48;
    this.H = 36;
    this.workCanvas = document.createElement("canvas");
    this.workCanvas.width = this.W;
    this.workCanvas.height = this.H;
    this.wctx = this.workCanvas.getContext("2d", { willReadFrequently: true });

    this.stream = null;
    this.active = false;
    this.timerId = null;

    // MediaPipe Hands state
    this.hands = null;
    this.mlLoaded = false;
    this.mlReady = false;
    this.mlBusy = false;
    this.mlTimeouts = 0;
    this.latestLandmarks = null;
    this.lastMlFrameAt = 0;

    // Fallback CV state (non-freezing 2-frame motion)
    this.prevGray = null;

    // Shared normalized tracking state (0..1 space, mirrored)
    this.anchorX = 0.5;
    this.anchorY = 0.5;
    this.smoothX = 0.5;
    this.smoothY = 0.5;
    this.hasLock = false;
    this.lastSeenAt = 0;
    this.lastZoneY = "mid";
    this.lastCmdAt = 0;
    this.lastCmd = "";
    this.sensitivity = 1.0;
    this.lastLabel = "";
    this.labelUntil = 0;
    this.trail = [];
  }

  async start() {
    if (this.active) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus("⚠ Open http://127.0.0.1:8080 (Camera blocked on file://)");
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 30 }, facingMode: "user" },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      this.active = true;
      this.prevGray = null;
      this.hasLock = false;
      this.lastZoneY = "mid";
      this.latestLandmarks = null;
      this.trail = [];
      this.onStatus("📷 Loading AI Hand Sensor...");

      this._initMediaPipe();
      this.timerId = setInterval(() => this._tick(), 40);
      return true;
    } catch (err) {
      this.onStatus(`📷 Camera blocked (${err.name || "denied"}). Allow Camera.`);
      return false;
    }
  }

  stop() {
    this.active = false;
    if (this.timerId) clearInterval(this.timerId);
    this.timerId = null;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.prevGray = null;
    this.hasLock = false;
    this.latestLandmarks = null;
    this.mlBusy = false;
  }

  async _initMediaPipe() {
    if (this.hands) return;
    try {
      if (!window.Hands) {
        await new Promise((resolve, reject) => {
          const existing = document.querySelector('script[data-mp-hands="1"]');
          if (existing) {
            existing.addEventListener("load", resolve, { once: true });
            existing.addEventListener("error", reject, { once: true });
            setTimeout(() => reject(new Error("timeout")), 4000);
            return;
          }
          const s = document.createElement("script");
          s.src = `${MP_HANDS_BASE}/hands.js`;
          s.async = true;
          s.dataset.mpHands = "1";
          s.onload = resolve;
          s.onerror = reject;
          setTimeout(() => reject(new Error("timeout")), 4000);
          document.head.appendChild(s);
        });
      }
      if (!window.Hands || !this.active) return;

      const hands = new window.Hands({
        locateFile: (file) => `${MP_HANDS_BASE}/${file}`,
      });
      hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 0,
        minDetectionConfidence: 0.55,
        minTrackingConfidence: 0.50,
      });
      hands.onResults((res) => this._onMediaPipeResults(res));
      this.hands = hands;
      this.mlLoaded = true;
      this.mlTimeouts = 0;
      this.onStatus("🤖 AI Hand Loading — Motion Sensor Ready!");
    } catch (_) {
      this.mlLoaded = false;
      this.mlReady = false;
      this.onStatus("📷 Motion Hand Sensor Active — Wave Hand ▲ ▼ ◄ ►");
    }
  }

  _onMediaPipeResults(results) {
    this.mlBusy = false;
    this.mlTimeouts = 0;
    if (!this.active) return;
    if (!this.mlReady) {
      this.mlReady = true;
      this.onStatus("🤖 AI Hand Skeleton Locked — Show Hand!");
    }
    const now = performance.now();
    const lms = results?.multiHandLandmarks?.[0];
    if (!lms) {
      this.latestLandmarks = null;
      if (now - this.lastSeenAt > 900) {
        this.hasLock = false;
        this.lastZoneY = "mid";
        this.trail = [];
      }
      return;
    }

    this.latestLandmarks = lms;
    this.lastSeenAt = now;
    // Mirrored normalized palm (9) + index tip (8) blend
    const px = 1.0 - lms[9].x;
    const py = (lms[9].y * 0.65) + (lms[8].y * 0.35);
    this._updateTrackingPoint(px, py, now);
  }

  _tick() {
    if (!this.active || this.video.readyState < 2) return;
    const now = performance.now();

    // Watchdog: never let mlBusy stall permanently if MediaPipe WASM hangs
    if (this.mlBusy && now - this.lastMlFrameAt > 1200) {
      this.mlBusy = false;
      this.mlTimeouts++;
      if (this.mlTimeouts >= 2) {
        this.mlLoaded = false;
        this.mlReady = false;
        this.onStatus("📷 Switched to Fast Motion Hand Sensor ▲ ▼ ◄ ►");
      }
    }

    if (this.hands && this.mlLoaded && !this.mlBusy && now - this.lastMlFrameAt >= 70) {
      this.mlBusy = true;
      this.lastMlFrameAt = now;
      this.hands.send({ image: this.video }).catch(() => {
        this.mlBusy = false;
      });
    }

    // Keep fast CV active until MediaPipe returns its first real landmark frame
    if (!this.mlReady) {
      this._processFallbackCV(now);
    }

    this._drawPreview(now);
  }

  _fire(cmd, now) {
    this.lastCmdAt = now;
    this.lastCmd = cmd;
    this.lastLabel = cmd.toUpperCase();
    this.labelUntil = now + 520;
    this.onCommand(cmd);
    this.anchorX = this.smoothX;
    this.anchorY = this.smoothY;
  }

  _updateTrackingPoint(nx, ny, now) {
    const topLine = 0.34;
    const botLine = 0.70;

    if (!this.hasLock) {
      this.smoothX = nx;
      this.smoothY = ny;
      this.anchorX = nx;
      this.anchorY = ny;
      this.hasLock = true;
      this.lastZoneY = ny < topLine ? "top" : ny > botLine ? "bot" : "mid";
    } else {
      const prevSX = this.smoothX;
      const prevSY = this.smoothY;
      this.smoothX += (nx - this.smoothX) * 0.65;
      this.smoothY += (ny - this.smoothY) * 0.65;

      const vx = this.smoothX - prevSX;
      const vy = this.smoothY - prevSY;
      const curZoneY = this.smoothY < topLine ? "top" : this.smoothY > botLine ? "bot" : "mid";

      let fired = false;
      if (curZoneY !== this.lastZoneY && now - this.lastCmdAt > 240) {
        if (curZoneY === "top") {
          this._fire("up", now);
          fired = true;
          this.lastZoneY = curZoneY;
        } else if (curZoneY === "bot" && !(this.lastCmd === "up" && now - this.lastCmdAt < 280)) {
          this._fire("down", now);
          fired = true;
          this.lastZoneY = curZoneY;
        } else if (curZoneY === "mid") {
          this.lastZoneY = curZoneY;
        }
      } else if (curZoneY === "mid") {
        this.lastZoneY = curZoneY;
      }

      if (!fired) {
        if (Math.abs(vx) > 0.03 && Math.sign(vx) !== Math.sign(this.smoothX - this.anchorX)) {
          this.anchorX = prevSX;
        }
        if (Math.abs(vy) > 0.025 && Math.sign(vy) !== Math.sign(this.smoothY - this.anchorY)) {
          this.anchorY = prevSY;
        }

        const dx = this.smoothX - this.anchorX;
        const dy = this.smoothY - this.anchorY;
        const sens = Math.max(0.4, Math.min(2.0, this.sensitivity));

        const threshX = 0.11 / sens;
        const threshY = 0.085 / sens;
        const scoreX = Math.abs(dx) / threshX;
        const scoreY = Math.abs(dy) / threshY;

        if ((scoreX >= 1.0 || scoreY >= 1.0) && now - this.lastCmdAt > 260) {
          const preferVert = scoreY >= scoreX && Math.abs(dy) >= Math.abs(dx) * 0.78;
          const cmd = preferVert ? (dy < 0 ? "up" : "down") : (dx < 0 ? "left" : "right");

          const isOpp =
            (cmd === "up" && this.lastCmd === "down") ||
            (cmd === "down" && this.lastCmd === "up") ||
            (cmd === "left" && this.lastCmd === "right") ||
            (cmd === "right" && this.lastCmd === "left");

          if (isOpp && now - this.lastCmdAt < 280) {
            this.anchorX = this.smoothX;
            this.anchorY = this.smoothY;
          } else {
            this._fire(cmd, now);
          }
        } else {
          this.anchorX += (this.smoothX - this.anchorX) * 0.035;
          this.anchorY += (this.smoothY - this.anchorY) * 0.035;
        }
      }
    }

    this.trail.push({ x: this.smoothX, y: this.smoothY });
    if (this.trail.length > 8) this.trail.shift();
  }

  /** Non-freezing 2-frame motion tracker (used while MediaPipe loads or offline) */
  _processFallbackCV(now) {
    const W = this.W;
    const H = this.H;
    const ctx = this.wctx;

    ctx.save();
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(this.video, 0, 0, W, H);
    ctx.restore();

    const frame = ctx.getImageData(0, 0, W, H).data;
    const gray = new Uint8Array(W * H);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      gray[i] = (frame[p] * 77 + frame[p + 1] * 150 + frame[p + 2] * 29) >> 8;
    }

    if (!this.prevGray) {
      this.prevGray = gray;
      return;
    }

    let sumX = 0;
    let sumY = 0;
    let totalW = 0;
    let motionPixels = 0;
    let topRowsSum = 0;
    let topRowsCount = 0;

    for (let y = 0; y < H; y++) {
      let rowHits = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const diff = Math.abs(gray[i] - this.prevGray[i]);
        if (diff > 12) {
          const w = diff * diff;
          sumX += x * w;
          sumY += y * w;
          totalW += w;
          motionPixels++;
          rowHits++;
        }
      }
      if (rowHits >= 2 && topRowsCount < 4) {
        topRowsSum += y;
        topRowsCount++;
      }
    }

    this.prevGray = gray;

    if (motionPixels >= 6 && motionPixels < W * H * 0.45 && totalW > 0) {
      const cx = (sumX / totalW) / W;
      const topY = (topRowsCount > 0 ? topRowsSum / topRowsCount : (sumY / totalW)) / H;
      const cy = (sumY / totalW) / H;
      this.lastSeenAt = now;
      this._updateTrackingPoint(cx, (cy * 0.75 + topY * 0.25), now);
    } else if (now - this.lastSeenAt > 1200) {
      this.hasLock = false;
      this.lastZoneY = "mid";
      this.trail = [];
    }
  }

  _drawPreview(now) {
    const pctx = this.pctx;
    const pw = this.preview.width;
    const ph = this.preview.height;

    pctx.save();
    pctx.translate(pw, 0);
    pctx.scale(-1, 1);
    pctx.drawImage(this.video, 0, 0, pw, ph);
    pctx.restore();

    const topY = ph * 0.34;
    const botY = ph * 0.70;

    pctx.fillStyle = "rgba(56, 217, 169, 0.14)";
    pctx.fillRect(0, 0, pw, topY);
    pctx.fillStyle = "rgba(234, 179, 56, 0.14)";
    pctx.fillRect(0, botY, pw, ph - botY);

    pctx.strokeStyle = "rgba(56, 217, 169, 0.55)";
    pctx.lineWidth = 1;
    pctx.beginPath(); pctx.moveTo(0, topY); pctx.lineTo(pw, topY); pctx.stroke();

    pctx.strokeStyle = "rgba(234, 179, 56, 0.45)";
    pctx.beginPath(); pctx.moveTo(0, botY); pctx.lineTo(pw, botY); pctx.stroke();

    pctx.fillStyle = "rgba(255, 255, 255, 0.80)";
    pctx.font = "bold 9px sans-serif";
    pctx.fillText("▲ UP / JUMP", 6, 12);
    pctx.fillText("▼ DOWN / SLIDE", 6, ph - 5);

    // Draw full 21-landmark MediaPipe hand skeleton when AI lock is active!
    if (this.latestLandmarks) {
      const lms = this.latestLandmarks;
      pctx.strokeStyle = "#38d9a9";
      pctx.lineWidth = 2;
      for (const [a, b] of HAND_CONNECTIONS) {
        pctx.beginPath();
        pctx.moveTo((1.0 - lms[a].x) * pw, lms[a].y * ph);
        pctx.lineTo((1.0 - lms[b].x) * pw, lms[b].y * ph);
        pctx.stroke();
      }
      pctx.fillStyle = "#ffe082";
      for (let i = 0; i < lms.length; i++) {
        pctx.beginPath();
        pctx.arc((1.0 - lms[i].x) * pw, lms[i].y * ph, i === 8 ? 4 : 2.2, 0, Math.PI * 2);
        pctx.fill();
      }
    } else if (this.hasLock) {
      if (this.trail.length > 1) {
        pctx.strokeStyle = "rgba(56, 217, 169, 0.75)";
        pctx.lineWidth = 2;
        pctx.beginPath();
        for (let i = 0; i < this.trail.length; i++) {
          const tx = this.trail[i].x * pw;
          const ty = this.trail[i].y * ph;
          if (i === 0) pctx.moveTo(tx, ty);
          else pctx.lineTo(tx, ty);
        }
        pctx.stroke();
      }
      const rx = this.smoothX * pw;
      const ry = this.smoothY * ph;
      pctx.strokeStyle = "#38d9a9";
      pctx.lineWidth = 2.5;
      pctx.beginPath();
      pctx.arc(rx, ry, 12, 0, Math.PI * 2);
      pctx.stroke();
    }

    if (now < this.labelUntil && this.lastLabel) {
      pctx.fillStyle = "rgba(10, 14, 12, 0.85)";
      pctx.fillRect(pw - 78, 4, 74, 20);
      pctx.fillStyle = "#38d9a9";
      pctx.font = "bold 11px sans-serif";
      pctx.fillText(`→ ${this.lastLabel}`, pw - 72, 18);
    }
  }
}

window.HandCameraTracker = HandCameraTracker;
