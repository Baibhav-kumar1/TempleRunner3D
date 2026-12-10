/**
 * Progressive Procedural Track Generator for TEMPLE RELIC
 * Starts gentle & forgiving (0-100m), then gradually introduces wooden bridges,
 * cliffs/waterfalls, underground passages, swinging traps, collapsing pathways, and gems.
 */
class TempleTrack {
  constructor() {
    this.nextId = 1;
    this.reset();
  }

  reset() {
    this.segments = [];
    this.generatedDist = 0;

    // Gentle starting runway (2 easy courtyard segments)
    const s0 = this._makeSegment(0, 10, 0, "straight", "temple", false);
    this.segments.push(s0);
    this.generatedDist += s0.length;
    this._extendChain(s0, 7);
  }

  _dirVectors(dirIndex) {
    const fwd = [[0, -1], [1, 0], [0, 1], [-1, 0]][dirIndex];
    const rgt = [[1, 0], [0, 1], [-1, 0], [0, -1]][dirIndex];
    return { fwd, rgt };
  }

  _pickBiome(dist) {
    if (dist < 100) return "temple";
    if (dist < 240) return Math.random() < 0.45 ? "wooden_bridge" : "temple";
    const r = Math.random();
    if (r < 0.30) return "underground";
    if (r < 0.58) return "wooden_bridge";
    return "temple";
  }

  _makeSegment(originX, originZ, dirIndex, type, biome, allowHazards = true) {
    const isCorner = type === "turn_left" || type === "turn_right" || type === "t_junction";
    const length = isCorner ? 6.0 : type === "gap" ? 18.0 : type === "narrow_bridge" ? 16.0 : 20.0;
    const distAtSpawn = this.generatedDist;

    const seg = {
      id: this.nextId++,
      originX,
      originZ,
      dirIndex,
      type,
      biome: isCorner ? "temple" : biome,
      length,
      distAtSpawn,
      hasWaterfall: !isCorner && biome !== "underground" && distAtSpawn >= 80 && Math.random() < 0.35,
      waterfallSide: Math.random() < 0.5 ? -1 : 1,
      hasStatue: !isCorner && biome === "temple" && Math.random() < 0.45,
      gapStart: type === "gap" ? 7.2 : 0,
      gapEnd: type === "gap" ? 10.4 : 0,
      collapseSafeLane: type === "collapsing" ? [-1, 0, 1][Math.floor(Math.random() * 3)] : 0,
      collapseAmount: 0,
      obstacles: [],
      coins: [],
      gems: [],
      powerups: [],
      leftBranch: null,
      rightBranch: null,
      nextSeg: null,
    };

    if (allowHazards && !isCorner) {
      this._populateSegment(seg, distAtSpawn);
    } else if (!isCorner) {
      for (let z = 6; z <= 16; z += 2.0) {
        seg.coins.push({ lane: 0, localZ: z, yOffset: 0, collected: false });
      }
    }
    return seg;
  }

  _populateSegment(seg, dist) {
    if (seg.type === "gap") {
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const z = seg.gapStart - 0.4 + t * (seg.gapEnd - seg.gapStart + 0.8);
        seg.coins.push({ lane: 0, localZ: z, yOffset: Math.sin(t * Math.PI) * 1.35, collected: false });
      }
      if (Math.random() < 0.30) {
        seg.gems.push({ lane: 0, localZ: (seg.gapStart + seg.gapEnd) * 0.5, yOffset: 1.55, collected: false });
      }
      return;
    }

    if (seg.type === "narrow_bridge") {
      for (let z = 3.5; z <= seg.length - 3.5; z += 2.2) {
        seg.coins.push({ lane: 0, localZ: z, yOffset: 0, collected: false });
      }
      return;
    }

    if (seg.type === "collapsing") {
      for (let z = 5.0; z <= 15.0; z += 2.2) {
        seg.coins.push({ lane: seg.collapseSafeLane, localZ: z, yOffset: 0, collected: false });
      }
      if (Math.random() < 0.4) {
        seg.gems.push({ lane: seg.collapseSafeLane, localZ: 10.0, yOffset: 0.25, collected: false });
      }
      return;
    }

    // Difficulty tier: 0 = easy warm-up (<100m), 1 = medium (100-260m), 2 = full (>260m)
    const tier = dist < 100 ? 0 : dist < 260 ? 1 : 2;
    const zSlots = tier === 0 ? [11.0] : (tier === 1 && Math.random() < 0.4) || tier === 2 ? [6.5, 14.2] : [10.0];

    for (const z of zSlots) {
      const roll = Math.random();
      if (tier === 0) {
        // Gentle early game: single fallen tree/rock or single pillar + plenty of coins
        const obsLane = [-1, 0, 1][Math.floor(Math.random() * 3)];
        const safeLane = obsLane === 0 ? 1 : 0;
        const kind = Math.random() < 0.55 ? "low_log" : "rock";
        seg.obstacles.push({ lane: obsLane, localZ: z, kind, phase: Math.random() * 6 });
        for (let cz = z - 3; cz <= z + 3; cz += 2) {
          seg.coins.push({ lane: safeLane, localZ: cz, yOffset: 0, collected: false });
        }
      } else if (roll < 0.26) {
        // Jumpable fallen trees or fire traps
        const openLane = [-1, 0, 1][Math.floor(Math.random() * 3)];
        const kind = Math.random() < 0.5 ? "low_log" : "fire_totem";
        for (const lane of [-1, 0, 1]) {
          if (lane !== openLane || (tier === 2 && Math.random() < 0.5)) {
            seg.obstacles.push({ lane, localZ: z, kind, phase: 0 });
          }
        }
        seg.coins.push({ lane: 0, localZ: z, yOffset: 1.25, collected: false });
      } else if (roll < 0.50) {
        // Overhead carved arch / swinging trap (slide under!)
        for (const lane of [-1, 0, 1]) {
          seg.obstacles.push({ lane, localZ: z, kind: "high_arch", phase: 0 });
        }
        for (let cz = z - 2; cz <= z + 2; cz += 2) {
          seg.coins.push({ lane: 0, localZ: cz, yOffset: -0.25, collected: false });
        }
      } else if (tier >= 2 && roll < 0.68) {
        // Swinging pendulum blade!
        seg.obstacles.push({ lane: 0, localZ: z, kind: "swing_blade", phase: Math.random() * Math.PI * 2 });
        seg.coins.push({ lane: 0, localZ: z, yOffset: 0.1, collected: false });
      } else {
        // Rocks & broken pillars leaving at least 1 clear lane
        const safeLane = [-1, 0, 1][Math.floor(Math.random() * 3)];
        for (const lane of [-1, 0, 1]) {
          if (lane !== safeLane && (tier === 2 || Math.random() < 0.65)) {
            const kind = Math.random() < 0.5 ? "pillar" : "rock";
            seg.obstacles.push({ lane, localZ: z, kind, phase: 0 });
          }
        }
        for (let cz = z - 2; cz <= z + 2; cz += 2) {
          seg.coins.push({ lane: safeLane, localZ: cz, yOffset: 0, collected: false });
        }
      }
    }

    // Rare Glowing Gem
    if (dist >= 60 && Math.random() < 0.18) {
      const gemLane = [-1, 0, 1][Math.floor(Math.random() * 3)];
      seg.gems.push({ lane: gemLane, localZ: 10.2, yOffset: 0.35, collected: false });
    }

    // Power-up spawn
    if (Math.random() < 0.22) {
      const kinds = ["magnet", "shield", "boost"];
      const lane = [-1, 0, 1][Math.floor(Math.random() * 3)];
      seg.powerups.push({
        lane,
        localZ: 16.5,
        kind: kinds[Math.floor(Math.random() * kinds.length)],
        collected: false,
      });
    }
  }

  _nextSegmentOriginForTurn(cornerSeg, targetDir) {
    const { fwd } = this._dirVectors(cornerSeg.dirIndex);
    const { fwd: newFwd } = this._dirVectors(targetDir);
    const cx = cornerSeg.originX + fwd[0] * 3.0;
    const cz = cornerSeg.originZ + fwd[1] * 3.0;
    return {
      x: cx + newFwd[0] * 2.6,
      z: cz + newFwd[1] * 2.6,
    };
  }

  _pickNextType(prevType, dist) {
    const isPrevCorner = prevType === "turn_left" || prevType === "turn_right" || prevType === "t_junction";
    if (isPrevCorner) return "straight";

    // Stage 0 (<90m): straight courtyard runs only so player warms up smoothly
    if (dist < 90) return "straight";

    // Stage 1 (90-220m): introduce gaps, gentle turns, and wooden bridges
    if (dist < 220) {
      const r = Math.random();
      if (r < 0.56) return "straight";
      if (r < 0.74) return "gap";
      if (r < 0.87) return "turn_left";
      return "turn_right";
    }

    // Stage 2 (220m+): full variety including narrow bridges, collapsing slabs, and T-junctions
    const r = Math.random();
    if (r < 0.36) return "straight";
    if (r < 0.52) return "gap";
    if (r < 0.64) return "narrow_bridge";
    if (r < 0.74) return "collapsing";
    if (r < 0.83) return "turn_left";
    if (r < 0.92) return "turn_right";
    return "t_junction";
  }

  _createChildAfter(seg, forcedType = null) {
    const type = forcedType || this._pickNextType(seg.type, this.generatedDist);
    const biome = this._pickBiome(this.generatedDist);
    const { fwd } = this._dirVectors(seg.dirIndex);
    const nx = seg.originX + fwd[0] * seg.length;
    const nz = seg.originZ + fwd[1] * seg.length;
    const child = this._makeSegment(nx, nz, seg.dirIndex, type, biome, true);
    this.generatedDist += child.length;
    seg.nextSeg = child;
    return child;
  }

  _extendChain(fromSeg, count) {
    let cur = fromSeg;
    for (let i = 0; i < count; i++) {
      if (cur.type === "turn_left") {
        if (!cur.leftBranch) {
          const ld = (cur.dirIndex + 3) % 4;
          const pos = this._nextSegmentOriginForTurn(cur, ld);
          cur.leftBranch = this._makeSegment(pos.x, pos.z, ld, "straight", "temple", true);
          this.generatedDist += cur.leftBranch.length;
        }
        cur = cur.leftBranch;
        this.segments.push(cur);
        continue;
      }
      if (cur.type === "turn_right") {
        if (!cur.rightBranch) {
          const rd = (cur.dirIndex + 1) % 4;
          const pos = this._nextSegmentOriginForTurn(cur, rd);
          cur.rightBranch = this._makeSegment(pos.x, pos.z, rd, "straight", "temple", true);
          this.generatedDist += cur.rightBranch.length;
        }
        cur = cur.rightBranch;
        this.segments.push(cur);
        continue;
      }
      if (cur.type === "t_junction") {
        break;
      }

      cur = this._createChildAfter(cur, null);
      this.segments.push(cur);

      if (cur.type === "turn_left") {
        const ld = (cur.dirIndex + 3) % 4;
        const pos = this._nextSegmentOriginForTurn(cur, ld);
        cur.leftBranch = this._makeSegment(pos.x, pos.z, ld, "straight", "temple", true);
        cur = cur.leftBranch;
        this.segments.push(cur);
      } else if (cur.type === "turn_right") {
        const rd = (cur.dirIndex + 1) % 4;
        const pos = this._nextSegmentOriginForTurn(cur, rd);
        cur.rightBranch = this._makeSegment(pos.x, pos.z, rd, "straight", "temple", true);
        cur = cur.rightBranch;
        this.segments.push(cur);
      } else if (cur.type === "t_junction") {
        const ld = (cur.dirIndex + 3) % 4;
        const rd = (cur.dirIndex + 1) % 4;
        const lPos = this._nextSegmentOriginForTurn(cur, ld);
        const rPos = this._nextSegmentOriginForTurn(cur, rd);
        cur.leftBranch = this._makeSegment(lPos.x, lPos.z, ld, "straight", "temple", true);
        cur.rightBranch = this._makeSegment(rPos.x, rPos.z, rd, "straight", "temple", true);
        this._createChildAfter(cur.leftBranch, "straight");
        this._createChildAfter(cur.rightBranch, "straight");
        break;
      }
    }
  }

  commitTurn(cornerSeg, direction) {
    const chosen = direction === "left" ? cornerSeg.leftBranch : cornerSeg.rightBranch;
    if (!chosen) return null;

    const idx = this.segments.indexOf(cornerSeg);
    if (idx !== -1) {
      this.segments = this.segments.slice(0, idx + 1);
    }
    this.segments.push(chosen);
    let tail = chosen;
    if (chosen.nextSeg) {
      this.segments.push(chosen.nextSeg);
      tail = chosen.nextSeg;
    }
    this._extendChain(tail, 6);
    return chosen;
  }

  ensureAhead(currentSeg) {
    const idx = this.segments.indexOf(currentSeg);
    if (idx > 2) {
      this.segments.splice(0, idx - 2);
    }
    const last = this.segments[this.segments.length - 1];
    if (
      last &&
      last.type !== "t_junction" &&
      last.type !== "turn_left" &&
      last.type !== "turn_right" &&
      this.segments.length < 8
    ) {
      this._extendChain(last, 5);
    }
  }

  getAllRenderableSegments() {
    const out = new Set(this.segments);
    for (const s of this.segments) {
      if (s.leftBranch) {
        out.add(s.leftBranch);
        if (s.leftBranch.nextSeg) out.add(s.leftBranch.nextSeg);
      }
      if (s.rightBranch) {
        out.add(s.rightBranch);
        if (s.rightBranch.nextSeg) out.add(s.rightBranch.nextSeg);
      }
    }
    return Array.from(out);
  }
}

window.TempleTrack = TempleTrack;
