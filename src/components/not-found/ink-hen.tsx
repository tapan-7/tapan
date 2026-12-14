"use client";

import React, { useEffect, useRef } from "react";
import { motion, AnimatePresence, useMotionValue } from "framer-motion";

export type HenState = "perched" | "fleeing" | "returning";

export interface HenObstacle {
  left: number;
  right: number;
  topY: number;
}

export type HenSurfacePoly = Array<{ x: number; y: number }>;

const ARC_DURATION = 0.55;
const RUN_SPEED = 440;
const CLIMB_SPEED = 240;
const HEN_GRAVITY = 1050;

export function getHenTripTimings(targetX: number, viewportWidth = 1280) {
  const jumpDist = Math.max(80, Math.min(225, Math.round(viewportWidth * 0.21)));
  const jumpLandX = targetX + jumpDist;
  const offscreenX = Math.max(
    jumpLandX + 140,
    Math.round(viewportWidth * 0.65) + 140,
  );
  const runDist = offscreenX - jumpLandX;
  const runDuration = runDist / RUN_SPEED;
  const totalDuration = ARC_DURATION + runDuration;
  const peakLift = viewportWidth < 640 ? 34 : 48;
  return {
    jumpDist,
    jumpLandX,
    offscreenX,
    peakLift,
    arcDuration: ARC_DURATION,
    runDuration,
    totalDuration,
  };
}

export function InkHen({
  state,
  reducedMotion,
  targetX = 0,
  targetY = 0,
  groundDropY = 185,
  viewportWidth = 1280,
  getSurfacePolys,
  onFled,
  onReturned,
}: {
  state: HenState;
  reducedMotion: boolean;
  targetX?: number;
  targetY?: number;
  groundDropY?: number;
  viewportWidth?: number;
  getSurfacePolys?: () => HenSurfacePoly[];
  onFled?: () => void;
  onReturned?: () => void;
}) {
  const isFleeing = state === "fleeing";
  const isReturning = state === "returning";
  const isMoving = isFleeing || isReturning;
  const {
    jumpDist,
    jumpLandX,
    offscreenX,
    peakLift,
    arcDuration,
  } = getHenTripTimings(targetX, viewportWidth);

  const mx = useMotionValue(targetX);
  const my = useMotionValue(targetY);
  const mRotate = useMotionValue(0);
  const poseRef = useRef({ x: targetX, y: targetY, rotate: 0 });

  useEffect(() => {
    if (state === "perched") {
      poseRef.current = { x: targetX, y: targetY, rotate: 0 };
      mx.set(targetX);
      my.set(targetY);
      mRotate.set(0);
      return;
    }

    if (reducedMotion) {
      if (state === "fleeing") {
        poseRef.current = { x: offscreenX, y: groundDropY, rotate: 0 };
        mx.set(offscreenX);
        my.set(groundDropY);
        mRotate.set(0);
        if (onFled) onFled();
      } else {
        poseRef.current = { x: targetX, y: targetY, rotate: 0 };
        mx.set(targetX);
        my.set(targetY);
        mRotate.set(0);
      }
      return;
    }

    let rafId = 0;
    const startX = poseRef.current.x;
    const startY = poseRef.current.y;
    const startTime = performance.now();

    const sampleSurface = (x: number, polys: HenSurfacePoly[]) => {
      let bestY = groundDropY;
      let bestSlope = 0;

      for (const poly of polys) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const dx = b.x - a.x;
          if (Math.abs(dx) < 0.5) continue;
          if ((a.x <= x && b.x >= x) || (b.x <= x && a.x >= x)) {
            const t = (x - a.x) / dx;
            const ey = a.y + (b.y - a.y) * t;
            if (ey < bestY) {
              bestY = ey;
              bestSlope = (b.y - a.y) / dx;
            }
          }
        }
      }

      return { y: bestY, slope: bestSlope };
    };

    const getSurfaceAt = (x: number) => {
      const polys = getSurfacePolys ? getSurfacePolys() : [];
      const c = sampleSurface(x, polys);
      const l = sampleSurface(x - 10, polys);
      const r = sampleSurface(x + 10, polys);
      let best = c;
      if (l.y < best.y) best = l;
      if (r.y < best.y) best = r;
      return best;
    };

    if (state === "fleeing") {
      const alreadyOnGround = startY >= groundDropY - 8;
      const landX = alreadyOnGround
        ? startX
        : Math.min(offscreenX, startX + jumpDist);
      const jumpDur = alreadyOnGround ? 0 : arcDuration;
      const peakY = Math.min(startY, groundDropY) - peakLift;
      let prevTime = startTime;
      let curX = startX;
      let walkY = alreadyOnGround ? startY : groundDropY;
      let walkVy = 0;

      const step = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
        prevTime = now;
        const elapsed = (now - startTime) / 1000;
        let ny = walkY;
        let nrot = 6;

        if (elapsed < jumpDur && jumpDur > 0) {
          const u = elapsed / jumpDur;
          curX = startX + (landX - startX) * u;
          if (u < 0.5) {
            const p = u * 2;
            const e = 1 - (1 - p) * (1 - p);
            ny = startY + (peakY - startY) * e;
            nrot = -14 * e;
          } else {
            const p = (u - 0.5) * 2;
            const e = p * p;
            ny = peakY + (groundDropY - peakY) * e;
            nrot = -14 + 20 * e;
          }
          walkY = ny;
          walkVy = 0;
        } else {
          const hereBefore = getSurfaceAt(curX);
          const isGrounded = walkY >= Math.min(hereBefore.y, groundDropY) - 3 && walkVy >= 0;
          const speed = isGrounded && Math.abs(hereBefore.slope) < 0.55 ? RUN_SPEED : CLIMB_SPEED;
          curX = Math.min(offscreenX, curX + speed * dt);

          const here = getSurfaceAt(curX);
          const ahead = getSurfaceAt(curX + 36);
          const floorY = Math.min(here.y, groundDropY);

          if (floorY < walkY - 14) {
            if (walkVy >= 0) {
              const jumpH = walkY - floorY + 18;
              walkVy = -Math.sqrt(2 * HEN_GRAVITY * jumpH);
            }
            curX -= speed * dt * 0.72;
            walkVy += HEN_GRAVITY * dt;
            walkY += walkVy * dt;
            nrot = Math.max(-18, Math.min(18, walkVy * 0.022));
          } else if (Math.abs(walkY - floorY) <= 14 && walkVy >= 0) {
            walkY = floorY;
            walkVy = 0;
            if (ahead.y < walkY - 14) {
              const jumpH = walkY - ahead.y + 18;
              walkVy = -Math.sqrt(2 * HEN_GRAVITY * jumpH);
            }
            const slopeDeg = Math.atan(here.slope) * (180 / Math.PI);
            nrot =
              floorY < groundDropY - 2
                ? Math.max(-22, Math.min(22, slopeDeg))
                : 6;
          } else {
            walkVy += HEN_GRAVITY * dt;
            walkY += walkVy * dt;
            if (walkVy > 0 && walkY >= floorY) {
              walkY = floorY;
              walkVy = 0;
            }
            nrot = Math.max(-18, Math.min(18, walkVy * 0.022));
          }
          ny = walkY;
        }

        poseRef.current = { x: curX, y: ny, rotate: nrot };
        mx.set(curX);
        my.set(ny);
        mRotate.set(nrot);

        if (curX < offscreenX - 0.5) {
          rafId = requestAnimationFrame(step);
        } else if (onFled) {
          onFled();
        }
      };

      rafId = requestAnimationFrame(step);
      return () => cancelAnimationFrame(rafId);
    }

    const retStartX = Math.max(startX, jumpLandX + 40);
    const peakY = Math.min(targetY, groundDropY) - peakLift;
    let prevTime = startTime;
    let curX = retStartX;
    let walkY = groundDropY;
    let walkVy = 0;
    let hopStartTime = -1;
    let hopStartY = groundDropY;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      let ny = walkY;
      let nrot = 0;

      if (hopStartTime < 0) {
        const hereBefore = getSurfaceAt(curX);
        const isGrounded = walkY >= Math.min(hereBefore.y, groundDropY) - 3 && walkVy >= 0;
        const speed = isGrounded && Math.abs(hereBefore.slope) < 0.55 ? RUN_SPEED : CLIMB_SPEED;
        curX = Math.max(jumpLandX, curX - speed * dt);

        const here = getSurfaceAt(curX);
        const ahead = getSurfaceAt(curX - 36);
        const floorY = Math.min(here.y, groundDropY);

        if (floorY < walkY - 14) {
          if (walkVy >= 0) {
            const jumpH = walkY - floorY + 18;
            walkVy = -Math.sqrt(2 * HEN_GRAVITY * jumpH);
          }
          curX += speed * dt * 0.72;
          walkVy += HEN_GRAVITY * dt;
          walkY += walkVy * dt;
          nrot = Math.max(-18, Math.min(18, walkVy * 0.022));
        } else if (Math.abs(walkY - floorY) <= 14 && walkVy >= 0) {
          walkY = floorY;
          walkVy = 0;
          if (ahead.y < walkY - 14 && curX > jumpLandX + 18) {
            const jumpH = walkY - ahead.y + 18;
            walkVy = -Math.sqrt(2 * HEN_GRAVITY * jumpH);
          }
          const slopeDeg = -Math.atan(here.slope) * (180 / Math.PI);
          nrot =
            floorY < groundDropY - 2
              ? Math.max(-22, Math.min(22, slopeDeg))
              : 6;
        } else {
          walkVy += HEN_GRAVITY * dt;
          walkY += walkVy * dt;
          if (walkVy > 0 && walkY >= floorY) {
            walkY = floorY;
            walkVy = 0;
          }
          nrot = Math.max(-18, Math.min(18, walkVy * 0.022));
        }
        ny = walkY;

        if (curX <= jumpLandX + 0.5) {
          hopStartTime = now;
          hopStartY = walkY;
        }

        poseRef.current = { x: curX, y: ny, rotate: nrot };
        mx.set(curX);
        my.set(ny);
        mRotate.set(nrot);
        rafId = requestAnimationFrame(step);
        return;
      }

      const u = Math.min(1, (now - hopStartTime) / (arcDuration * 1000));
      curX = jumpLandX + (targetX - jumpLandX) * u;
      if (u < 0.5) {
        const p = u * 2;
        const e = 1 - (1 - p) * (1 - p);
        ny = hopStartY + (peakY - hopStartY) * e;
        nrot = 4 - 14 * e;
      } else {
        const p = (u - 0.5) * 2;
        const e = p * p;
        ny = peakY + (targetY - peakY) * e;
        nrot = -10 + 10 * e;
      }
      const here = getSurfaceAt(curX);
      if (here.y < ny) {
        ny = here.y;
      }

      poseRef.current = { x: curX, y: ny, rotate: nrot };
      mx.set(curX);
      my.set(ny);
      mRotate.set(nrot);

      if (u < 1) {
        rafId = requestAnimationFrame(step);
      } else if (onReturned) {
        onReturned();
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [state, targetX, targetY, groundDropY, viewportWidth, getSurfacePolys, onFled, onReturned, reducedMotion, jumpDist, jumpLandX, offscreenX, peakLift, arcDuration, mx, my, mRotate]);

  return (
    <motion.div
      style={{ x: mx, y: my, rotate: mRotate }}
      className="pointer-events-none relative w-16 h-16 sm:w-20 sm:h-20 select-none"
      aria-hidden="true"
    >
      <AnimatePresence>
        {isFleeing && !reducedMotion && (
          <motion.span
            initial={{ opacity: 0, y: 4, scale: 0.6 }}
            animate={{ opacity: [0, 1, 1, 0], y: -14, scale: 1.1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="absolute -top-3 left-1/2 -translate-x-1/2 font-mono font-black text-sm text-primary"
          >
            !
          </motion.span>
        )}
      </AnimatePresence>

      <svg
        viewBox="0 0 80 80"
        className="w-full h-full overflow-visible text-foreground"
        style={{ transform: isReturning ? "scaleX(-1)" : "scaleX(1)" }}
      >
        <motion.g
          animate={
            isMoving && !reducedMotion ? { y: [0, -3, 0] } : { y: 0 }
          }
          transition={{
            repeat: isMoving ? Infinity : 0,
            duration: 0.14,
            ease: "easeInOut",
          }}
        >
          <path
            d="M20 46 Q12 36 8 28 Q16 32 22 38 Q16 27 14 19 Q23 26 27 36"
            fill="currentColor"
          />

          <path
            d="M20 46 C20 34, 34 28, 48 34 C58 38, 62 48, 56 56 C50 62, 24 62, 20 46 Z"
            fill="currentColor"
          />

          <circle cx="53" cy="29" r="9.5" fill="currentColor" />

          <path
            d="M47 21 Q48 13 52 17 Q55 12 57 18 Q61 15 60 22 Z"
            fill="currentColor"
            className="text-primary"
          />

          <polygon points="61,27 69,30 61,33" className="fill-primary" />

          <circle cx="56" cy="27" r="1.4" className="fill-background" />

          <motion.path
            d="M30 40 C38 36, 46 40, 46 48 C40 52, 30 50, 30 40 Z"
            fill="currentColor"
            className="text-background/25"
            style={{ originX: "38px", originY: "40px" }}
            animate={
              isMoving && !reducedMotion
                ? { rotate: [-42, 28, -42], y: [-4, 2, -4] }
                : { rotate: 0, y: 0 }
            }
            transition={{
              repeat: isMoving ? Infinity : 0,
              duration: 0.16,
              ease: "easeInOut",
            }}
          />

          {!isMoving ? (
            <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="36" y1="59" x2="36" y2="68" />
              <line x1="34" y1="68" x2="39" y2="68" />
              <line x1="45" y1="59" x2="45" y2="68" />
              <line x1="43" y1="68" x2="48" y2="68" />
            </g>
          ) : (
            <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <motion.line
                x1="36"
                y1="59"
                x2="34"
                y2="68"
                style={{ originX: "36px", originY: "59px" }}
                animate={
                  !reducedMotion ? { rotate: [-38, 38, -38] } : undefined
                }
                transition={{ repeat: Infinity, duration: 0.16 }}
              />
              <motion.line
                x1="45"
                y1="59"
                x2="47"
                y2="68"
                style={{ originX: "45px", originY: "59px" }}
                animate={
                  !reducedMotion ? { rotate: [38, -38, 38] } : undefined
                }
                transition={{ repeat: Infinity, duration: 0.16 }}
              />
            </g>
          )}
        </motion.g>
      </svg>
    </motion.div>
  );
}
