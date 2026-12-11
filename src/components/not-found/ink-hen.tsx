"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";

export type HenState = "perched" | "fleeing" | "returning";

const ARC_DURATION = 0.55;
const RUN_SPEED = 480;

export function getHenTripTimings(targetX: number) {
  const jumpLandX = targetX + 225;
  const offscreenX = Math.max(jumpLandX + 160, 1100);
  const runDist = offscreenX - jumpLandX;
  const runDuration = runDist / RUN_SPEED;
  const totalDuration = ARC_DURATION + runDuration;
  return {
    jumpLandX,
    offscreenX,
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
}: {
  state: HenState;
  reducedMotion: boolean;
  targetX?: number;
  targetY?: number;
  groundDropY?: number;
}) {
  const isFleeing = state === "fleeing";
  const isReturning = state === "returning";
  const isMoving = isFleeing || isReturning;
  const {
    jumpLandX,
    offscreenX,
    arcDuration,
    runDuration,
    totalDuration,
  } = getHenTripTimings(targetX);

  return (
    <motion.div
      initial={{ x: targetX, y: targetY, opacity: 1, rotate: 0 }}
      animate={
        isFleeing
          ? reducedMotion
            ? { x: offscreenX, y: groundDropY, opacity: 1, rotate: 0 }
            : {
                x: [targetX, targetX + 105, jumpLandX, offscreenX],
                y: [targetY, targetY - 48, groundDropY, groundDropY],
                rotate: [0, -14, 6, 8],
                opacity: 1,
              }
          : isReturning
            ? reducedMotion
              ? { x: targetX, y: targetY, opacity: 1, rotate: 0 }
              : {
                  x: [offscreenX, jumpLandX, targetX + 105, targetX],
                  y: [groundDropY, groundDropY, targetY - 48, targetY],
                  rotate: [8, 4, -10, 0],
                  opacity: 1,
                }
            : {
                x: targetX,
                y: targetY,
                opacity: 1,
                rotate: 0,
              }
      }
      transition={
        isFleeing
          ? {
              duration: reducedMotion ? 0.2 : totalDuration,
              times: [
                0,
                (arcDuration * 0.5) / totalDuration,
                arcDuration / totalDuration,
                1,
              ],
              ease: ["easeOut", "easeIn", "linear"],
            }
          : isReturning
            ? {
                duration: reducedMotion ? 0.2 : totalDuration,
                times: [
                  0,
                  runDuration / totalDuration,
                  (runDuration + arcDuration * 0.5) / totalDuration,
                  1,
                ],
                ease: ["linear", "easeOut", "easeIn"],
              }
            : {
                duration: 0,
              }
      }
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
