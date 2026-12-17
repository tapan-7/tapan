"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Home, RotateCcw } from "lucide-react";
import { LiquidWave } from "@/components/ui/liquid-wave";
import {
  InkHen,
  HenState,
  HenSurfacePoly,
} from "@/components/not-found/ink-hen";

interface BodyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  baseAngle: number;
  mode: "rest" | "grabbed" | "physics" | "resetting";
  grabLocalX: number;
  grabLocalY: number;
  cursorX: number;
  cursorY: number;
  pointerId: number;
  lastClientX: number;
  lastClientY: number;
  lastTime: number;
}

type Vec2 = { x: number; y: number };

const FOUR_PARTS: Array<Array<[number, number]>> = [
  [
    [0.089, -0.445],
    [0.3, -0.445],
    [0.3, 0.455],
    [0.089, 0.455],
  ],
  [
    [-0.422, 0.155],
    [0.444, 0.145],
    [0.444, 0.291],
    [-0.422, 0.291],
  ],
  [
    [0.1, -0.445],
    [0.256, -0.445],
    [-0.211, 0.155],
    [-0.422, 0.155],
  ],
];

function sampleEggPoly(): Array<[number, number]> {
  const segs: Array<[Vec2, Vec2, Vec2, Vec2]> = [
    [
      { x: 220, y: 78 },
      { x: 220, y: 116 },
      { x: 152, y: 146 },
      { x: 94, y: 146 },
    ],
    [
      { x: 94, y: 146 },
      { x: 42, y: 146 },
      { x: 10, y: 117 },
      { x: 10, y: 78 },
    ],
    [
      { x: 10, y: 78 },
      { x: 10, y: 39 },
      { x: 42, y: 10 },
      { x: 94, y: 10 },
    ],
    [
      { x: 94, y: 10 },
      { x: 152, y: 10 },
      { x: 220, y: 40 },
      { x: 220, y: 78 },
    ],
  ];
  const pts: Array<[number, number]> = [];
  for (const [p0, p1, p2, p3] of segs) {
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      const u = 1 - t;
      const x =
        u * u * u * p0.x +
        3 * u * u * t * p1.x +
        3 * u * t * t * p2.x +
        t * t * t * p3.x;
      const y =
        u * u * u * p0.y +
        3 * u * u * t * p1.y +
        3 * u * t * t * p2.y +
        t * t * t * p3.y;
      pts.push([(x - 115) / 230, (y - 77.5) / 155]);
    }
  }
  return pts;
}

const EGG_POLY: Array<[number, number]> = sampleEggPoly();

function getWorldParts(
  idx: number,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rad: number,
): Vec2[][] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const parts = idx === 1 ? [EGG_POLY] : FOUR_PARTS;
  return parts.map((poly) =>
    poly.map(([nx, ny]) => {
      const px = nx * w;
      const py = ny * h;
      return {
        x: cx + px * c - py * s,
        y: cy + px * s + py * c,
      };
    }),
  );
}

function satPolygons(
  polyA: Vec2[],
  polyB: Vec2[],
): { nx: number; ny: number; pen: number } | null {
  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNy = 0;

  for (let p = 0; p < 2; p++) {
    const poly = p === 0 ? polyA : polyB;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey);
      if (len < 1e-6) continue;
      const ax = -ey / len;
      const ay = ex / len;

      let minA = Infinity;
      let maxA = -Infinity;
      for (const pt of polyA) {
        const proj = pt.x * ax + pt.y * ay;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }

      let minB = Infinity;
      let maxB = -Infinity;
      for (const pt of polyB) {
        const proj = pt.x * ax + pt.y * ay;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }

      const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (overlap <= 0) return null;

      if (overlap < minOverlap) {
        minOverlap = overlap;
        const centerA = (minA + maxA) * 0.5;
        const centerB = (minB + maxB) * 0.5;
        if (centerB >= centerA) {
          bestNx = ax;
          bestNy = ay;
        } else {
          bestNx = -ax;
          bestNy = -ay;
        }
      }
    }
  }

  return { nx: bestNx, ny: bestNy, pen: minOverlap };
}

function findDeepestCollision(
  partsA: Vec2[][],
  partsB: Vec2[][],
): { nx: number; ny: number; pen: number } | null {
  let best: { nx: number; ny: number; pen: number } | null = null;
  for (const pa of partsA) {
    for (const pb of partsB) {
      const hit = satPolygons(pa, pb);
      if (hit && (!best || hit.pen > best.pen)) {
        best = hit;
      }
    }
  }
  return best;
}

const FOUR_HULL: Array<[number, number]> = [
  [0.1, -0.445],
  [0.3, -0.445],
  [0.444, 0.145],
  [0.444, 0.291],
  [0.3, 0.455],
  [0.089, 0.455],
  [-0.422, 0.291],
  [-0.422, 0.155],
];

function getDirectionalExtents(i: number, w: number, h: number, rad: number) {
  if (i === 1) {
    const hx = Math.hypot(w * 0.45 * Math.cos(rad), h * 0.44 * Math.sin(rad));
    const hy = Math.hypot(w * 0.45 * Math.sin(rad), h * 0.44 * Math.cos(rad));
    return { left: hx, right: hx, up: hy, down: hy };
  }
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [nx, ny] of FOUR_HULL) {
    const px = nx * w;
    const py = ny * h;
    const rx = px * c - py * s;
    const ry = px * s + py * c;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }
  return { left: -minX, right: maxX, up: -minY, down: maxY };
}

function getFourGroundTorque(w: number, h: number, rad: number) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const cmOffsetX = 0.12 * w * c - 0.1 * h * s;

  let maxY = -Infinity;
  const rotated: Array<{ x: number; y: number }> = [];
  for (const [nx, ny] of FOUR_HULL) {
    const px = nx * w;
    const py = ny * h;
    const rx = px * c - py * s;
    const ry = px * s + py * c;
    rotated.push({ x: rx, y: ry });
    if (ry > maxY) maxY = ry;
  }

  let minSupportX = Infinity;
  let maxSupportX = -Infinity;
  let sumSupportX = 0;
  let count = 0;

  for (const pt of rotated) {
    if (maxY - pt.y <= 6) {
      if (pt.x < minSupportX) minSupportX = pt.x;
      if (pt.x > maxSupportX) maxSupportX = pt.x;
      sumSupportX += pt.x;
      count++;
    }
  }

  if (count === 0) return 0;
  if (cmOffsetX >= minSupportX && cmOffsetX <= maxSupportX) {
    return 0;
  }

  const pivotX = sumSupportX / count;
  return (cmOffsetX - pivotX) * 0.016;
}

function createInitialBodies(): BodyState[] {
  return [
    {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      omega: 0,
      baseAngle: 0,
      mode: "rest",
      grabLocalX: 0,
      grabLocalY: 0,
      cursorX: 0,
      cursorY: 0,
      pointerId: -1,
      lastClientX: 0,
      lastClientY: 0,
      lastTime: 0,
    },
    {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: -3,
      omega: 0,
      baseAngle: -3,
      mode: "rest",
      grabLocalX: 0,
      grabLocalY: 0,
      cursorX: 0,
      cursorY: 0,
      pointerId: -1,
      lastClientX: 0,
      lastClientY: 0,
      lastTime: 0,
    },
    {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      omega: 0,
      baseAngle: 0,
      mode: "rest",
      grabLocalX: 0,
      grabLocalY: 0,
      cursorX: 0,
      cursorY: 0,
      pointerId: -1,
      lastClientX: 0,
      lastClientY: 0,
      lastTime: 0,
    },
  ];
}

export function Interactive404() {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hasMoved, setHasMoved] = useState(false);
  const [grabbingIdx, setGrabbingIdx] = useState<number | null>(null);
  const [henState, setHenState] = useState<HenState>("perched");
  const [eggPos, setEggPos] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [henGroundDropY, setHenGroundDropY] = useState(185);
  const [viewportWidth, setViewportWidth] = useState(1280);

  const containerRef = useRef<HTMLElement>(null);
  const groundLineRef = useRef<HTMLDivElement>(null);
  const digitRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const origCentersRef = useRef<Array<{ x: number; y: number } | null>>([
    null,
    null,
    null,
  ]);
  const bodiesRef = useRef<BodyState[]>(createInitialBodies());
  const reducedMotionRef = useRef(false);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const henStateRef = useRef<HenState>("perched");
  const henFledOffscreenRef = useRef(true);
  const returningTargetRef = useRef<{ x: number; y: number; angle: number }>({
    x: 0,
    y: 0,
    angle: -3,
  });

  const computeHenSurfacePolys = useCallback((): HenSurfacePoly[] => {
    const eggOrig = origCentersRef.current[1];
    const eggEl = digitRefs.current[1];
    const groundLine = groundLineRef.current;
    if (!eggOrig || !eggEl || !groundLine) return [];
    const groundRect = groundLine.getBoundingClientRect();
    const groundY = groundRect.top + groundRect.height * 0.63;
    const dropY = Math.round(eggEl.offsetHeight * 0.86);
    const polys: HenSurfacePoly[] = [];

    for (const idx of [0, 2]) {
      const o = bodiesRef.current[idx];
      const oEl = digitRefs.current[idx];
      const oOrig = origCentersRef.current[idx];
      if (!oEl || !oOrig) continue;
      const rad = (o.angle * Math.PI) / 180;
      const oExt = getDirectionalExtents(
        idx,
        oEl.offsetWidth,
        oEl.offsetHeight,
        rad,
      );
      const worldBottom = oOrig.y + o.y + oExt.down;
      if (worldBottom >= groundY - 58) {
        const parts = getWorldParts(
          idx,
          oOrig.x + o.x,
          oOrig.y + o.y,
          oEl.offsetWidth,
          oEl.offsetHeight,
          rad,
        );
        for (const part of parts) {
          polys.push(
            part.map((pt) => ({
              x: pt.x - eggOrig.x,
              y: dropY - (groundY - pt.y),
            })),
          );
        }
      }
    }
    return polys;
  }, []);

  const updateHenState = useCallback((next: HenState) => {
    henStateRef.current = next;
    if (next === "fleeing") {
      henFledOffscreenRef.current = false;
    }
    setHenState(next);
  }, []);

  const handleHenFled = useCallback(() => {
    henFledOffscreenRef.current = true;
  }, []);

  const handleHenReturned = useCallback(() => {
    returningTargetRef.current = {
      x: bodiesRef.current[1].x,
      y: bodiesRef.current[1].y,
      angle: bodiesRef.current[1].angle,
    };
    updateHenState("perched");
  }, [updateHenState]);

  const isEggObstructed = useCallback(() => {
    const egg = bodiesRef.current[1];
    const eggEl = digitRefs.current[1];
    const eggOrig = origCentersRef.current[1];
    if (!eggEl || !eggOrig) return false;
    if (
      egg.mode === "grabbed" ||
      Math.hypot(egg.vx, egg.vy) > 0.25 ||
      Math.abs(egg.omega) > 0.25
    ) {
      return true;
    }
    const eggCx = eggOrig.x + egg.x;
    const eggCy = eggOrig.y + egg.y;
    const eggRad = (egg.angle * Math.PI) / 180;
    const eggExt = getDirectionalExtents(
      1,
      eggEl.offsetWidth,
      eggEl.offsetHeight,
      eggRad,
    );
    for (const idx of [0, 2]) {
      const other = bodiesRef.current[idx];
      const otherEl = digitRefs.current[idx];
      const otherOrig = origCentersRef.current[idx];
      if (!otherEl || !otherOrig) continue;
      const ox = otherOrig.x + other.x;
      const oy = otherOrig.y + other.y;
      const oRad = (other.angle * Math.PI) / 180;
      const oExt = getDirectionalExtents(
        idx,
        otherEl.offsetWidth,
        otherEl.offsetHeight,
        oRad,
      );
      const overlapX =
        Math.abs(ox - eggCx) < (eggExt.left + eggExt.right) * 0.35;
      const isAboveEgg =
        oy + oExt.down <= eggCy - eggExt.up * 0.25 &&
        oy + oExt.down >= eggCy - eggExt.up - 40;
      if (overlapX && isAboveEgg) {
        return true;
      }
    }
    return false;
  }, []);

  const scheduleHenReturn = useCallback(
    (delay = 3200) => {
      if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      returnTimerRef.current = setTimeout(() => {
        if (!henFledOffscreenRef.current) {
          scheduleHenReturn(600);
          return;
        }
        if (isEggObstructed()) {
          scheduleHenReturn(1200);
          return;
        }

        const egg = bodiesRef.current[1];
        const eggEl = digitRefs.current[1];
        let topOffsetX = 0;
        let topOffsetY = 0;

        if (eggEl) {
          const a = eggEl.offsetWidth * 0.44;
          const b = eggEl.offsetHeight * 0.42;
          const rad = (egg.angle * Math.PI) / 180;
          const baseRad = (egg.baseAngle * Math.PI) / 180;
          const curTopY = Math.hypot(a * Math.sin(rad), b * Math.cos(rad));
          const baseTopY = Math.hypot(
            a * Math.sin(baseRad),
            b * Math.cos(baseRad),
          );
          topOffsetX =
            (-(a * a - b * b) * Math.sin(rad) * Math.cos(rad)) / (curTopY || 1);
          topOffsetY = baseTopY - curTopY;
        }

        const nextX = egg.x + topOffsetX;
        const nextY = egg.y + topOffsetY;
        returningTargetRef.current = { x: egg.x, y: egg.y, angle: egg.angle };
        setEggPos({ x: nextX, y: nextY });
        updateHenState("returning");
        if (reducedMotionRef.current) {
          settleTimerRef.current = setTimeout(() => {
            handleHenReturned();
          }, 250);
        }
      }, delay);
    },
    [handleHenReturned, isEggObstructed, updateHenState],
  );

  useEffect(() => {
    henStateRef.current = henState;
  }, [henState]);

  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const updateMotion = () => {
      setReducedMotion(motionQuery.matches);
      reducedMotionRef.current = motionQuery.matches;
    };

    updateMotion();
    motionQuery.addEventListener("change", updateMotion);

    const measureHenGround = () => {
      setViewportWidth(window.innerWidth);
      const eggEl = digitRefs.current[1];
      if (eggEl) {
        setHenGroundDropY(Math.round(eggEl.offsetHeight * 0.86));
      }
    };

    measureHenGround();
    const clearCenters = () => {
      origCentersRef.current = [null, null, null];
      measureHenGround();
    };
    window.addEventListener("resize", clearCenters);

    return () => {
      motionQuery.removeEventListener("change", updateMotion);
      window.removeEventListener("resize", clearCenters);
      if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const container = containerRef.current;
      const groundLine = groundLineRef.current;

      if (container && groundLine) {
        const bodies = bodiesRef.current;
        const allResting =
          bodies[0].mode === "rest" &&
          bodies[1].mode === "rest" &&
          bodies[2].mode === "rest" &&
          origCentersRef.current[0] !== null &&
          origCentersRef.current[1] !== null &&
          origCentersRef.current[2] !== null;

        if (!allResting) {
          const contRect = container.getBoundingClientRect();
          const groundRect = groundLine.getBoundingClientRect();
          const groundY = groundRect.top + groundRect.height * 0.63;

          const metrics: Array<{
            w: number;
            h: number;
            ox: number;
            oy: number;
            minX: number;
            maxX: number;
            minY: number;
            maxY: number;
          } | null> = [null, null, null];

          for (let i = 0; i < 3; i++) {
            const el = digitRefs.current[i];
            const b = bodies[i];
            if (!el) continue;

            if (!origCentersRef.current[i]) {
              const r = el.getBoundingClientRect();
              origCentersRef.current[i] = {
                x: r.left + r.width * 0.5 - b.x,
                y: r.top + r.height * 0.5 - b.y,
              };
            }

            const origCenter = origCentersRef.current[i]!;
            const w = el.offsetWidth;
            const h = el.offsetHeight;
            const rad = (b.angle * Math.PI) / 180;
            const ext = getDirectionalExtents(i, w, h, rad);

            const minX = contRect.left + ext.left + 8 - origCenter.x;
            const maxX = contRect.right - ext.right - 8 - origCenter.x;
            const minY = contRect.top + 68 + ext.up - origCenter.y;
            const maxY = groundY - ext.down - origCenter.y;

            metrics[i] = {
              w,
              h,
              ox: origCenter.x,
              oy: origCenter.y,
              minX,
              maxX,
              minY,
              maxY,
            };

            if (b.mode === "grabbed") {
              const isOnGround = b.y >= maxY - 2;

              if (!reducedMotionRef.current) {
                if (!isOnGround) {
                  const swingForce =
                    (-b.vx * Math.cos(rad) - b.vy * Math.sin(rad)) * 0.14;
                  const gravityRestore =
                    (b.grabLocalX * Math.cos(rad) -
                      b.grabLocalY * Math.sin(rad)) *
                    -0.011;

                  b.omega = (b.omega + swingForce + gravityRestore) * 0.91;
                  b.angle += b.omega;
                } else {
                  b.omega *= 0.45;
                }

                const newRad = (b.angle * Math.PI) / 180;
                const newExt = getDirectionalExtents(i, w, h, newRad);
                const newMaxY = groundY - newExt.down - origCenter.y;

                const newRotX =
                  b.grabLocalX * Math.cos(newRad) -
                  b.grabLocalY * Math.sin(newRad);
                const newRotY =
                  b.grabLocalX * Math.sin(newRad) +
                  b.grabLocalY * Math.cos(newRad);

                b.x = b.cursorX - origCenter.x - newRotX;
                b.y = b.cursorY - origCenter.y - newRotY;

                if (b.y > newMaxY) {
                  b.y = newMaxY;
                  b.omega *= -0.25;
                }
              } else {
                b.x = b.cursorX - origCenter.x - b.grabLocalX;
                b.y = b.cursorY - origCenter.y - b.grabLocalY;
                b.y = Math.min(maxY, b.y);
              }

              b.x = Math.max(minX, Math.min(maxX, b.x));
              b.y = Math.max(minY, b.y);
            } else if (b.mode === "physics") {
              if (!reducedMotionRef.current) {
                b.vy += 0.44;
                b.vx *= 0.992;
                b.vy *= 0.996;
                b.omega *= 0.97;
              }

              b.x += b.vx;
              b.y += b.vy;
              b.angle += b.omega;

              if (b.y >= maxY) {
                b.y = maxY;
                if (Math.abs(b.vy) > 1.2) {
                  b.vy = -b.vy * 0.36;
                  b.omega += b.vx * 0.14;
                } else {
                  b.vy = 0;
                }
                b.vx *= 0.84;

                if (!reducedMotionRef.current) {
                  const curRad = (b.angle * Math.PI) / 180;
                  if (i === 1) {
                    const stableAngle =
                      Math.round((b.angle - b.baseAngle) / 180) * 180 +
                      b.baseAngle;
                    const diff = stableAngle - b.angle;
                    b.omega = (b.omega + diff * 0.045) * 0.82;
                    if (Math.abs(diff) < 0.35 && Math.abs(b.omega) < 0.08) {
                      b.angle = stableAngle;
                      b.omega = 0;
                    }
                  } else {
                    const torque = getFourGroundTorque(w, h, curRad);
                    if (torque === 0) {
                      b.omega *= 0.55;
                      if (Math.abs(b.omega) < 0.12) {
                        b.omega = 0;
                      }
                    } else {
                      b.omega = (b.omega + torque) * 0.86;
                    }
                  }
                  const newRad = (b.angle * Math.PI) / 180;
                  const newExt = getDirectionalExtents(i, w, h, newRad);
                  const newMaxY = groundY - newExt.down - origCenter.y;
                  b.y = newMaxY;
                  metrics[i] = {
                    w,
                    h,
                    ox: origCenter.x,
                    oy: origCenter.y,
                    minX: contRect.left + newExt.left + 8 - origCenter.x,
                    maxX: contRect.right - newExt.right - 8 - origCenter.x,
                    minY: contRect.top + 68 + newExt.up - origCenter.y,
                    maxY: newMaxY,
                  };
                }

                if (
                  Math.abs(b.vx) < 0.05 &&
                  Math.abs(b.vy) < 0.05 &&
                  Math.abs(b.omega) < 0.08
                ) {
                  b.vx = 0;
                  b.vy = 0;
                  b.omega = 0;
                }
              }

              if (b.y < minY) {
                b.y = minY;
                b.vy = Math.abs(b.vy) * 0.4;
              }
              if (b.x < minX) {
                b.x = minX;
                b.vx = Math.abs(b.vx) * 0.45;
                b.omega -= b.vy * 0.12;
              }
              if (b.x > maxX) {
                b.x = maxX;
                b.vx = -Math.abs(b.vx) * 0.45;
                b.omega += b.vy * 0.12;
              }
            } else if (b.mode === "resetting") {
              b.x += (0 - b.x) * 0.16;
              b.y += (0 - b.y) * 0.16;
              b.angle += (b.baseAngle - b.angle) * 0.16;
              b.vx = 0;
              b.vy = 0;
              b.omega = 0;
              if (
                Math.abs(b.x) < 0.4 &&
                Math.abs(b.y) < 0.4 &&
                Math.abs(b.angle - b.baseAngle) < 0.3
              ) {
                b.x = 0;
                b.y = 0;
                b.angle = b.baseAngle;
                b.mode = "rest";
              }
            }
          }

          for (let iter = 0; iter < 3; iter++) {
            const eggBody = bodies[1];
            if (
              eggBody.mode !== "resetting" &&
              (henStateRef.current === "perched" ||
                henStateRef.current === "returning")
            ) {
              const eggMoved =
                Math.hypot(
                  eggBody.x - returningTargetRef.current.x,
                  eggBody.y - returningTargetRef.current.y,
                ) > 1.5 ||
                Math.abs(eggBody.angle - returningTargetRef.current.angle) >
                  1.5;
              const eggFast =
                Math.hypot(eggBody.vx, eggBody.vy) > 0.35 ||
                Math.abs(eggBody.omega) > 0.35 ||
                eggBody.mode === "grabbed";
              if (eggMoved || eggFast) {
                updateHenState("fleeing");
                scheduleHenReturn();
              }
            }

            for (let i = 0; i < 3; i++) {
              for (let j = i + 1; j < 3; j++) {
                const mi = metrics[i];
                const mj = metrics[j];
                if (!mi || !mj) continue;

                const bi = bodies[i];
                const bj = bodies[j];
                if (bi.mode === "resetting" || bj.mode === "resetting")
                  continue;

                const partsI = getWorldParts(
                  i,
                  mi.ox + bi.x,
                  mi.oy + bi.y,
                  mi.w,
                  mi.h,
                  (bi.angle * Math.PI) / 180,
                );
                const partsJ = getWorldParts(
                  j,
                  mj.ox + bj.x,
                  mj.oy + bj.y,
                  mj.w,
                  mj.h,
                  (bj.angle * Math.PI) / 180,
                );

                const hit = findDeepestCollision(partsI, partsJ);

                if (hit && hit.pen > 0.1) {
                  if (bi.mode === "rest") bi.mode = "physics";
                  if (bj.mode === "rest") bj.mode = "physics";

                  const iFixed = bi.mode === "grabbed";
                  const jFixed = bj.mode === "grabbed";
                  const { nx, ny, pen } = hit;

                  const rvx = bj.vx - bi.vx;
                  const rvy = bj.vy - bi.vy;
                  const velAlongNormal = rvx * nx + rvy * ny;

                  if (
                    (i === 1 || j === 1) &&
                    (henStateRef.current === "perched" ||
                      henStateRef.current === "returning") &&
                    (Math.abs(velAlongNormal) > 1.1 || iFixed || jFixed)
                  ) {
                    updateHenState("fleeing");
                    scheduleHenReturn();
                  }

                  if (iFixed && !jFixed) {
                    const targetJx = bj.x + nx * pen;
                    const targetJy = bj.y + ny * pen;
                    const clampedJx = Math.max(
                      mj.minX,
                      Math.min(mj.maxX, targetJx),
                    );
                    const clampedJy = Math.max(
                      mj.minY,
                      Math.min(mj.maxY, targetJy),
                    );
                    bj.x = clampedJx;
                    bj.y = clampedJy;
                    bi.x += clampedJx - targetJx;
                    bi.y += clampedJy - targetJy;
                  } else if (jFixed && !iFixed) {
                    const targetIx = bi.x - nx * pen;
                    const targetIy = bi.y - ny * pen;
                    const clampedIx = Math.max(
                      mi.minX,
                      Math.min(mi.maxX, targetIx),
                    );
                    const clampedIy = Math.max(
                      mi.minY,
                      Math.min(mi.maxY, targetIy),
                    );
                    bi.x = clampedIx;
                    bi.y = clampedIy;
                    bj.x += clampedIx - targetIx;
                    bj.y += clampedIy - targetIy;
                  } else {
                    const targetIx = bi.x - nx * pen * 0.5;
                    const targetIy = bi.y - ny * pen * 0.5;
                    const targetJx = bj.x + nx * pen * 0.5;
                    const targetJy = bj.y + ny * pen * 0.5;
                    const clampedIx = Math.max(
                      mi.minX,
                      Math.min(mi.maxX, targetIx),
                    );
                    const clampedIy = Math.max(
                      mi.minY,
                      Math.min(mi.maxY, targetIy),
                    );
                    const clampedJx = Math.max(
                      mj.minX,
                      Math.min(mj.maxX, targetJx),
                    );
                    const clampedJy = Math.max(
                      mj.minY,
                      Math.min(mj.maxY, targetJy),
                    );
                    bi.x = clampedIx + (clampedJx - targetJx);
                    bi.y = clampedIy + (clampedJy - targetJy);
                    bj.x = clampedJx + (clampedIx - targetIx);
                    bj.y = clampedJy + (clampedIy - targetIy);
                  }

                  if (iter === 0 && velAlongNormal < 0) {
                    const restitution =
                      Math.abs(velAlongNormal) > 1.2 ? 0.32 : 0;
                    const impulse = -(1 + restitution) * velAlongNormal * 0.5;

                    if (!iFixed) {
                      bi.vx -= impulse * nx;
                      bi.vy -= impulse * ny;
                      if (Math.abs(velAlongNormal) > 0.8) {
                        bi.omega -= (nx * rvy - ny * rvx) * 0.06;
                      }
                    }
                    if (!jFixed) {
                      bj.vx += impulse * nx;
                      bj.vy += impulse * ny;
                      if (Math.abs(velAlongNormal) > 0.8) {
                        bj.omega += (nx * rvy - ny * rvx) * 0.06;
                      }
                    }
                  }

                  bi.x = Math.max(mi.minX, Math.min(mi.maxX, bi.x));
                  bi.y = Math.max(mi.minY, Math.min(mi.maxY, bi.y));
                  bj.x = Math.max(mj.minX, Math.min(mj.maxX, bj.x));
                  bj.y = Math.max(mj.minY, Math.min(mj.maxY, bj.y));
                }
              }
            }
          }

          const eggBody = bodies[1];
          if (
            eggBody.mode !== "resetting" &&
            (henStateRef.current === "perched" ||
              henStateRef.current === "returning")
          ) {
            const eggMoved =
              Math.hypot(
                eggBody.x - returningTargetRef.current.x,
                eggBody.y - returningTargetRef.current.y,
              ) > 1.5 ||
              Math.abs(eggBody.angle - returningTargetRef.current.angle) > 1.5;
            const eggFast =
              Math.hypot(eggBody.vx, eggBody.vy) > 0.35 ||
              Math.abs(eggBody.omega) > 0.35 ||
              eggBody.mode === "grabbed";
            if (eggMoved || eggFast) {
              updateHenState("fleeing");
              scheduleHenReturn();
            }
          }

          for (let i = 0; i < 3; i++) {
            const el = digitRefs.current[i];
            const b = bodies[i];
            if (!el) continue;
            el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(
              1,
            )}px, 0) rotate(${b.angle.toFixed(2)}deg)`;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [scheduleHenReturn, updateHenState]);

  const handlePointerDown = (
    idx: number,
    e: React.PointerEvent<SVGPathElement>,
  ) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();

    const el = digitRefs.current[idx];
    const b = bodiesRef.current[idx];
    if (!el || !b) return;

    if (idx === 1) {
      if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      updateHenState("fleeing");
    }

    if (!origCentersRef.current[idx]) {
      const r = el.getBoundingClientRect();
      origCentersRef.current[idx] = {
        x: r.left + r.width * 0.5 - b.x,
        y: r.top + r.height * 0.5 - b.y,
      };
    }

    const origCenter = origCentersRef.current[idx]!;
    const currentCenterX = origCenter.x + b.x;
    const currentCenterY = origCenter.y + b.y;
    const dx = e.clientX - currentCenterX;
    const dy = e.clientY - currentCenterY;

    const rad = (-b.angle * Math.PI) / 180;
    b.grabLocalX = dx * Math.cos(rad) - dy * Math.sin(rad);
    b.grabLocalY = dx * Math.sin(rad) + dy * Math.cos(rad);
    b.cursorX = e.clientX;
    b.cursorY = e.clientY;
    b.mode = "grabbed";
    b.pointerId = e.pointerId;
    b.lastClientX = e.clientX;
    b.lastClientY = e.clientY;
    b.lastTime = performance.now();
    b.vx = 0;
    b.vy = 0;

    e.currentTarget.setPointerCapture(e.pointerId);
    setGrabbingIdx(idx);
    setHasMoved(true);
  };

  const handlePointerMove = (
    idx: number,
    e: React.PointerEvent<SVGPathElement>,
  ) => {
    const b = bodiesRef.current[idx];
    if (!b || b.mode !== "grabbed" || e.pointerId !== b.pointerId) return;

    const now = performance.now();
    const dt = Math.max(1, now - b.lastTime);
    b.vx = ((e.clientX - b.lastClientX) / dt) * 14;
    b.vy = ((e.clientY - b.lastClientY) / dt) * 14;
    b.cursorX = e.clientX;
    b.cursorY = e.clientY;
    b.lastClientX = e.clientX;
    b.lastClientY = e.clientY;
    b.lastTime = now;
  };

  const handlePointerUp = (
    idx: number,
    e: React.PointerEvent<SVGPathElement>,
  ) => {
    const b = bodiesRef.current[idx];
    if (!b || b.mode !== "grabbed" || e.pointerId !== b.pointerId) return;

    b.pointerId = -1;
    b.vx = Math.max(-16, Math.min(16, b.vx));
    b.vy = Math.max(-16, Math.min(16, b.vy));
    b.omega = Math.max(-5, Math.min(5, b.omega));
    b.mode = "physics";
    setGrabbingIdx(null);

    if (idx === 1) {
      scheduleHenReturn();
    }
  };

  const handleKeyDown = (
    idx: number,
    e: React.KeyboardEvent<HTMLDivElement>,
  ) => {
    const b = bodiesRef.current[idx];
    if (!b) return;
    const step = e.shiftKey ? 24 : 10;

    if (e.key === "ArrowLeft") b.vx = -step * 0.45;
    else if (e.key === "ArrowRight") b.vx = step * 0.45;
    else if (e.key === "ArrowUp") b.vy = -step * 0.55;
    else if (e.key === "ArrowDown") b.vy = step * 0.35;
    else if (e.key === "0" || e.key === "Escape") {
      e.preventDefault();
      b.mode = "resetting";
      if (idx === 1) {
        returningTargetRef.current = { x: 0, y: 0, angle: -3 };
        updateHenState("perched");
      }
      return;
    } else {
      return;
    }

    e.preventDefault();
    if (idx === 1) {
      updateHenState("fleeing");
      scheduleHenReturn();
    }
    b.mode = "physics";
    setHasMoved(true);
  };

  const handleReset = () => {
    if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    bodiesRef.current.forEach((b) => {
      b.mode = "resetting";
    });
    returningTargetRef.current = { x: 0, y: 0, angle: -3 };
    setEggPos({ x: 0, y: 0 });
    updateHenState("perched");
    setHasMoved(false);
  };

  return (
    <motion.section
      ref={containerRef}
      initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reducedMotion ? 0 : 0.6 }}
      className="fixed inset-0 z-30 h-[100dvh] w-full overflow-hidden flex flex-col justify-between pt-20 pb-0 px-6 sm:px-10 md:px-16 bg-background"
    >
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-44 sm:h-52 z-10"
        style={{
          background:
            "linear-gradient(to top, hsl(var(--foreground) / 0.14) 0%, hsl(var(--foreground) / 0.06) 45%, transparent 100%)",
        }}
        aria-hidden="true"
      />
      <div className="fixed top-0 left-0 right-0 z-[75] pointer-events-none">
        <div className="w-full max-w-7xl mx-auto px-6 sm:px-10 py-5 sm:py-7 flex items-center justify-end">
          <div className="pointer-events-auto mr-[7.25rem] flex items-center gap-2 sm:gap-2.5 h-12">
            <button
              type="button"
              onClick={handleReset}
              disabled={!hasMoved}
              aria-label="Reset layout"
              className={`group relative overflow-hidden inline-flex items-center justify-center gap-1.5 w-12 h-12 rounded-full border text-xs font-mono uppercase tracking-wider transition-all duration-300 ${
                hasMoved
                  ? "border-border/80 bg-background/80 backdrop-blur-md text-foreground hover:border-foreground/40 cursor-pointer opacity-100"
                  : "border-border/50 bg-background/50 text-muted-foreground/50 cursor-default opacity-55"
              }`}
            >
              {hasMoved && <LiquidWave />}
              <span
                className={`relative z-10 flex items-center justify-center transition-colors duration-200 ${
                  hasMoved
                    ? "group-hover:text-background group-data-[wave-active=true]:text-background"
                    : ""
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </span>
            </button>

            <Link
              href="/"
              className="group relative overflow-hidden inline-flex items-center justify-center gap-1.5 w-12 h-12 rounded-full bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
            >
              <LiquidWave color="foreground" />
              <span className="relative z-10 flex items-center gap-1.5 group-hover:text-background group-data-[wave-active=true]:text-background transition-colors duration-200">
                <Home className="w-3.5 h-3.5" />
              </span>
            </Link>
          </div>
        </div>
      </div>

      <div className="relative z-30 max-w-6xl mx-auto w-full pt-2 flex items-start justify-start pointer-events-none">
        <div className="space-y-1">
          <p className="text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.22em] text-muted-foreground">
            404 // NOT FOUND
          </p>
          <p className="text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.22em] text-muted-foreground/75">
            A LITTLE DETOUR. NOTHING TO WORRY ABOUT.
          </p>
          <p
            className={`text-[11px] sm:text-xs font-mono tracking-[0.04em] text-muted-foreground/60 pt-1.5 transition-opacity duration-500 ${
              hasMoved ? "opacity-35" : "opacity-100"
            }`}
          >
            Everything is movable. Even the egg.
          </p>
        </div>
      </div>

      <div className="relative z-30 max-w-5xl mx-auto w-full mt-auto mb-0 flex flex-col items-center justify-end pointer-events-none">
        <div className="relative flex items-end justify-center gap-3 sm:gap-8 md:gap-10">
          <div
            ref={(el) => {
              digitRefs.current[0] = el;
            }}
            role="button"
            tabIndex={0}
            aria-label="First digit 4 — grab the digit shape to move, or use arrow keys"
            onKeyDown={(e) => handleKeyDown(0, e)}
            className={`pointer-events-none select-none w-[24vw] sm:w-[23vw] md:w-[19vw] lg:w-[17rem] xl:w-[19rem] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded-lg will-change-transform ${
              grabbingIdx === 0 ? "z-40" : "z-30"
            }`}
          >
            <svg
              viewBox="0 0 180 220"
              className="w-full h-auto overflow-visible pointer-events-none"
            >
              <path
                d="M108 12 L144 12 L144 142 L170 142 L170 174 L144 174 L144 210 L106 210 L106 174 L14 174 L14 144 L108 12 Z M106 62 L52 142 L106 142 Z"
                fill="currentColor"
                fillRule="evenodd"
                stroke="transparent"
                strokeWidth={8}
                onPointerDown={(e) => handlePointerDown(0, e)}
                onPointerMove={(e) => handlePointerMove(0, e)}
                onPointerUp={(e) => handlePointerUp(0, e)}
                onPointerCancel={(e) => handlePointerUp(0, e)}
                className={`pointer-events-auto touch-none ${
                  grabbingIdx === 0 ? "cursor-grabbing" : "cursor-grab"
                }`}
              />
            </svg>
          </div>

          <div className="relative flex flex-col items-center translate-y-1 sm:translate-y-2">
            <div className="pointer-events-none -mb-4 sm:-mb-8 z-40">
              <InkHen
                state={henState}
                reducedMotion={reducedMotion}
                targetX={eggPos.x}
                targetY={eggPos.y}
                groundDropY={henGroundDropY}
                viewportWidth={viewportWidth}
                getSurfacePolys={computeHenSurfacePolys}
                onFled={handleHenFled}
                onReturned={handleHenReturned}
              />
            </div>

            <div
              ref={(el) => {
                digitRefs.current[1] = el;
              }}
              role="button"
              tabIndex={0}
              aria-label="Flat egg-shaped zero — grab the egg shell to startle the hen, or use arrow keys"
              onKeyDown={(e) => handleKeyDown(1, e)}
              className={`pointer-events-none select-none w-[28vw] sm:w-[26vw] md:w-[22vw] lg:w-[19.5rem] xl:w-[21.5rem] text-foreground/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded-lg will-change-transform ${
                grabbingIdx === 1 ? "z-40" : "z-30"
              }`}
              style={{ transform: "rotate(-3deg)" }}
            >
              <svg
                viewBox="0 0 230 155"
                className="w-full h-auto overflow-visible pointer-events-none"
              >
                <path
                  d="M220 78 C220 116 152 146 94 146 C42 146 10 117 10 78 C10 39 42 10 94 10 C152 10 220 40 220 78 Z M184 78 C184 56 138 40 94 40 C60 40 42 56 42 78 C42 100 60 116 94 116 C138 116 184 100 184 78 Z"
                  fill="currentColor"
                  fillRule="evenodd"
                  stroke="transparent"
                  strokeWidth={8}
                  onPointerDown={(e) => handlePointerDown(1, e)}
                  onPointerMove={(e) => handlePointerMove(1, e)}
                  onPointerUp={(e) => handlePointerUp(1, e)}
                  onPointerCancel={(e) => handlePointerUp(1, e)}
                  className={`pointer-events-auto touch-none ${
                    grabbingIdx === 1 ? "cursor-grabbing" : "cursor-grab"
                  }`}
                />
              </svg>
            </div>
          </div>

          <div
            ref={(el) => {
              digitRefs.current[2] = el;
            }}
            role="button"
            tabIndex={0}
            aria-label="Second digit 4 — grab the digit shape to move, or use arrow keys"
            onKeyDown={(e) => handleKeyDown(2, e)}
            className={`pointer-events-none select-none w-[24vw] sm:w-[23vw] md:w-[19vw] lg:w-[17rem] xl:w-[19rem] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded-lg will-change-transform ${
              grabbingIdx === 2 ? "z-40" : "z-30"
            }`}
          >
            <svg
              viewBox="0 0 180 220"
              className="w-full h-auto overflow-visible pointer-events-none"
            >
              <path
                d="M108 12 L144 12 L144 142 L170 142 L170 174 L144 174 L144 210 L106 210 L106 174 L14 174 L14 144 L108 12 Z M106 62 L52 142 L106 142 Z"
                fill="currentColor"
                fillRule="evenodd"
                stroke="transparent"
                strokeWidth={8}
                onPointerDown={(e) => handlePointerDown(2, e)}
                onPointerMove={(e) => handlePointerMove(2, e)}
                onPointerUp={(e) => handlePointerUp(2, e)}
                onPointerCancel={(e) => handlePointerUp(2, e)}
                className={`pointer-events-auto touch-none ${
                  grabbingIdx === 2 ? "cursor-grabbing" : "cursor-grab"
                }`}
              />
            </svg>
          </div>
        </div>

        <div
          ref={groundLineRef}
          className="relative w-full max-w-5xl -mt-7 sm:-mt-9 pb-2 pointer-events-none"
        >
          <svg
            viewBox="0 0 920 56"
            className="w-full h-auto overflow-visible text-foreground block"
          >
            <defs>
              <filter id="inkGround">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.035"
                  numOctaves="2"
                  result="noise"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="noise"
                  scale="1.8"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </defs>

            <g filter="url(#inkGround)">
              <path
                d="M24 38 Q240 28 460 35 Q680 29 896 39"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.68"
              />
              <path
                d="M68 47 Q280 41 460 45 Q650 40 848 47"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.3"
              />

              <g
                opacity="0.26"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              >
                <line x1="140" y1="54" x2="188" y2="54" />
                <line x1="255" y1="62" x2="318" y2="61" />
                <line x1="418" y1="56" x2="498" y2="56" />
                <line x1="590" y1="64" x2="656" y2="63" />
                <line x1="726" y1="55" x2="778" y2="55" />
              </g>

              <g stroke="currentColor" strokeLinecap="round" opacity="0.68">
                <path
                  d="M362 35 Q412 24 460 33 Q508 24 558 35"
                  fill="none"
                  strokeWidth="2.4"
                />
                <path
                  d="M380 39 Q422 30 460 37 Q498 30 540 39"
                  fill="none"
                  strokeWidth="1.6"
                  opacity="0.75"
                />
              </g>

              <g>
                <path
                  d="M72 41 C72 22, 118 20, 122 41 Z"
                  fill="currentColor"
                  opacity="0.24"
                />
                <path
                  d="M72 41 C72 22, 118 20, 122 41 Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  opacity="0.72"
                />
                <path
                  d="M114 42 C114 30, 142 29, 144 42 Z"
                  fill="currentColor"
                  opacity="0.18"
                />
                <path
                  d="M114 42 C114 30, 142 29, 144 42 Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  opacity="0.68"
                />
                <ellipse
                  cx="56"
                  cy="41"
                  rx="11"
                  ry="5"
                  fill="currentColor"
                  opacity="0.22"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
              </g>

              <g>
                <path
                  d="M784 41 C786 19, 836 18, 840 41 Z"
                  fill="currentColor"
                  opacity="0.24"
                />
                <path
                  d="M784 41 C786 19, 836 18, 840 41 Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  opacity="0.72"
                />
                <path
                  d="M758 42 C759 31, 786 30, 788 42 Z"
                  fill="currentColor"
                  opacity="0.18"
                />
                <path
                  d="M758 42 C759 31, 786 30, 788 42 Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  opacity="0.68"
                />
              </g>

              <g
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                opacity="0.72"
              >
                <path
                  d="M168 36 Q158 18 148 10 M168 36 Q170 14 172 4 M168 36 Q180 18 190 12"
                  strokeWidth="2.1"
                />
                <path
                  d="M312 34 Q304 18 296 10 M312 34 Q314 14 318 6 M312 34 Q322 20 330 14"
                  strokeWidth="2"
                />
                <path
                  d="M608 34 Q600 18 592 12 M608 34 Q610 14 614 6 M608 34 Q620 18 628 12"
                  strokeWidth="2"
                />
                <path
                  d="M726 36 Q716 18 708 10 M726 36 Q728 14 732 5 M726 36 Q738 18 746 12"
                  strokeWidth="2.1"
                />
              </g>
            </g>
          </svg>
        </div>
      </div>
    </motion.section>
  );
}
