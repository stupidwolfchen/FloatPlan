import React, { useEffect, useRef } from 'react';
import type { PetMood, PetVariantId } from '../lib/appearance';

// Lanzai parts
import lzBody from '../assets/pets/rive/lanzai-parts/body_blank.png';
import lzSproutL from '../assets/pets/rive/lanzai-parts/sprout_left.png';
import lzSproutR from '../assets/pets/rive/lanzai-parts/sprout_right.png';
import lzArmL from '../assets/pets/rive/lanzai-parts/arm_left.png';
import lzArmR from '../assets/pets/rive/lanzai-parts/arm_right.png';
import lzHandL from '../assets/pets/rive/lanzai-parts/hand_left.png';
import lzHandR from '../assets/pets/rive/lanzai-parts/hand_right.png';
import lzEyesOpen from '../assets/pets/rive/lanzai-parts/face_eyes_open.png';
import lzEyesHappy from '../assets/pets/rive/lanzai-parts/face_eyes_happy.png';
import lzEyesSleep from '../assets/pets/rive/lanzai-parts/face_eyes_sleep.png';
import lzMouthSmile from '../assets/pets/rive/lanzai-parts/mouth_smile.png';
import lzMouthOpen from '../assets/pets/rive/lanzai-parts/mouth_open.png';
import lzBlush from '../assets/pets/rive/lanzai-parts/cheek_blush.png';

// Tuanzi parts
import tzBody from '../assets/pets/rive/tuanzi-parts/body_blank.png';
import tzEarL from '../assets/pets/rive/tuanzi-parts/ear_left.png';
import tzEarR from '../assets/pets/rive/tuanzi-parts/ear_right.png';
import tzTail from '../assets/pets/rive/tuanzi-parts/tail.png';
import tzArmL from '../assets/pets/rive/tuanzi-parts/arm_left.png';
import tzArmR from '../assets/pets/rive/tuanzi-parts/arm_right.png';
import tzPawL from '../assets/pets/rive/tuanzi-parts/paw_left.png';
import tzPawR from '../assets/pets/rive/tuanzi-parts/paw_right.png';
import tzEyesOpen from '../assets/pets/rive/tuanzi-parts/face_eyes_open.png';
import tzEyesHappy from '../assets/pets/rive/tuanzi-parts/face_eyes_happy.png';
import tzEyesSleep from '../assets/pets/rive/tuanzi-parts/face_eyes_sleep.png';
import tzMouthSmile from '../assets/pets/rive/tuanzi-parts/mouth_smile.png';
import tzMouthOpen from '../assets/pets/rive/tuanzi-parts/mouth_open.png';
import tzBlush from '../assets/pets/rive/tuanzi-parts/cheek_blush.png';

// Ata parts
import atBody from '../assets/pets/rive/ata-parts/body_blank.png';
import atTail from '../assets/pets/rive/ata-parts/tail.png';
import atArmL from '../assets/pets/rive/ata-parts/arm_left.png';
import atArmR from '../assets/pets/rive/ata-parts/arm_right.png';
import atLantern from '../assets/pets/rive/ata-parts/lantern.png';
import atFlag from '../assets/pets/rive/ata-parts/ai_flag.png';
import atEyesOpen from '../assets/pets/rive/ata-parts/face_eyes_open.png';
import atEyesHappy from '../assets/pets/rive/ata-parts/face_eyes_happy.png';
import atEyesSleep from '../assets/pets/rive/ata-parts/face_eyes_sleep.png';
import atMouthSmile from '../assets/pets/rive/ata-parts/mouth_smile.png';
import atMouthOpen from '../assets/pets/rive/ata-parts/mouth_open.png';
import atBlush from '../assets/pets/rive/ata-parts/cheek_blush.png';

export interface ArticulatedMascotProps {
  variant: PetVariantId;
  mood: PetMood;
  /** Pointer look normalized to -1..1. */
  lookX?: number;
  lookY?: number;
  isHover?: boolean;
  isPressed?: boolean;
  celebrating?: boolean;
  dndHidden?: boolean;
  size: number;
  reduceMotion?: boolean;
  filterStyle?: string;
}

const PART_URLS: Record<PetVariantId, Record<string, string>> = {
  dewdrop: {
    body: lzBody,
    sproutL: lzSproutL,
    sproutR: lzSproutR,
    armL: lzArmL,
    armR: lzArmR,
    handL: lzHandL,
    handR: lzHandR,
    eyesOpen: lzEyesOpen,
    eyesHappy: lzEyesHappy,
    eyesSleep: lzEyesSleep,
    mouthSmile: lzMouthSmile,
    mouthOpen: lzMouthOpen,
    blush: lzBlush,
  },
  cat: {
    body: tzBody,
    earL: tzEarL,
    earR: tzEarR,
    tail: tzTail,
    armL: tzArmL,
    armR: tzArmR,
    pawL: tzPawL,
    pawR: tzPawR,
    eyesOpen: tzEyesOpen,
    eyesHappy: tzEyesHappy,
    eyesSleep: tzEyesSleep,
    mouthSmile: tzMouthSmile,
    mouthOpen: tzMouthOpen,
    blush: tzBlush,
  },
  otter: {
    body: atBody,
    tail: atTail,
    armL: atArmL,
    armR: atArmR,
    lantern: atLantern,
    flag: atFlag,
    eyesOpen: atEyesOpen,
    eyesHappy: atEyesHappy,
    eyesSleep: atEyesSleep,
    mouthSmile: atMouthSmile,
    mouthOpen: atMouthOpen,
    blush: atBlush,
  },
};

const imageCache = new Map<string, HTMLImageElement>();

function getPartImage(url: string): HTMLImageElement {
  let img = imageCache.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    imageCache.set(url, img);
  }
  return img;
}

function isReady(img: HTMLImageElement | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

interface SpringState {
  v: number;
  vel: number;
  target: number;
  k: number;
  d: number;
}

function makeSpring(k: number, d: number): SpringState {
  return { v: 0, vel: 0, target: 0, k, d };
}

function stepSpring(s: SpringState, dt: number): void {
  const f = (s.target - s.v) * s.k - s.vel * s.d;
  s.vel += f * dt;
  s.v += s.vel * dt;
}

/**
 * 60fps Canvas multi-part watercolor mascot renderer (Lanzai / Tuanzi / Ata):
 * - Drives independent eyes (blink / happy / sleep), ears/sprouts, tail, lantern pendulum,
 *   AI flag, waving arms, and rim-clipped perched paws directly from bundled parts.
 * - Pauses automatically when tab is hidden or reduceMotion is enabled.
 */
export const ArticulatedMascot: React.FC<ArticulatedMascotProps> = ({
  variant,
  mood,
  lookX = 0,
  lookY = 0,
  isHover = false,
  isPressed = false,
  celebrating = false,
  dndHidden = false,
  size,
  reduceMotion = false,
  filterStyle,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({
    variant,
    mood,
    lookX,
    lookY,
    isHover,
    isPressed,
    celebrating,
    dndHidden,
    size,
    reduceMotion,
  });
  propsRef.current = {
    variant,
    mood,
    lookX,
    lookY,
    isHover,
    isPressed,
    celebrating,
    dndHidden,
    size,
    reduceMotion,
  };

  // Preload parts for active variant
  useEffect(() => {
    const urls = PART_URLS[variant];
    Object.values(urls).forEach(getPartImage);
  }, [variant]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const secL = makeSpring(115, 7.2);
    const secR = makeSpring(115, 7.2);
    const tail = makeSpring(70, 5.2);
    const lantern = makeSpring(48, 3.4);

    let blinkTimer = 2.1;
    let blinkT = 0;
    let earTwitchTimer = 2.6;
    let lastMs = performance.now();
    let rafId = 0;

    const drawSoftBody = (
      img: HTMLImageElement,
      w: number,
      h: number,
      whipX: number,
      breatheAmp: number,
    ) => {
      const slices = 16;
      const sh = img.naturalHeight / slices;
      const dh = h / slices;
      for (let i = 0; i < slices; i++) {
        const ratio = 1 - i / slices;
        const dx = whipX * ratio * ratio;
        const sw = w * (1 + Math.sin(ratio * Math.PI) * breatheAmp);
        ctx.drawImage(
          img,
          0,
          i * sh,
          img.naturalWidth,
          sh + 0.5,
          -sw / 2 + dx,
          -h + i * dh,
          sw,
          dh + 0.6,
        );
      }
    };

    const drawEyes = (
      pack: Record<string, HTMLImageElement>,
      w: number,
      h: number,
      isHappy: boolean,
      isSleepy: boolean,
      bT: number,
    ) => {
      if (isSleepy && isReady(pack.eyesSleep)) {
        ctx.drawImage(pack.eyesSleep, -w / 2, -h / 2, w, h);
        return;
      }
      if (isHappy && isReady(pack.eyesHappy)) {
        ctx.drawImage(pack.eyesHappy, -w / 2, -h / 2, w, h);
        return;
      }
      if (!isReady(pack.eyesOpen)) return;
      const sy = bT > 0 ? Math.max(0.08, Math.abs(Math.cos(bT * Math.PI))) : 1;
      ctx.save();
      ctx.scale(1, sy);
      ctx.drawImage(pack.eyesOpen, -w / 2, -h / 2, w, h);
      ctx.restore();
    };

    const renderFrame = (nowMs: number) => {
      const p = propsRef.current;
      const dt = Math.min(0.035, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const t = p.reduceMotion ? 0 : nowMs / 1000;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.round(p.size * 1.62);
      const cssH = Math.round(p.size * 1.54);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const isSleepy = p.mood === 'sleepy' || p.mood === 'paused';
      const isAi = p.mood === 'ai_waiting';
      const isHappy = p.celebrating || p.mood === 'celebrating' || p.mood === 'petted' || p.mood === 'feeding';
      const breathe = p.reduceMotion ? 0 : Math.sin(t * (isSleepy ? 1.5 : 2.8));

      // Blink & ear-twitch timers
      if (!p.reduceMotion) {
        blinkTimer -= dt;
        if (blinkTimer <= 0 && !isSleepy && !isHappy) {
          blinkT = 0.001;
          blinkTimer = 2.4 + Math.random() * 2.5;
        }
        if (blinkT > 0) {
          blinkT += dt / 0.14;
          if (blinkT >= 1) blinkT = 0;
        }
        earTwitchTimer -= dt;
        if (earTwitchTimer <= 0 && p.variant === 'cat' && !isSleepy) {
          if (Math.random() > 0.5) secL.vel -= 7.5;
          else secR.vel += 7.5;
          earTwitchTimer = 2.2 + Math.random() * 3.0;
        }
      }

      const whip = p.lookX * 6.5 + (p.isHover ? Math.sin(t * 5) * 1.4 : 0);
      secL.target = -whip * 0.025 + Math.sin(t * 2.4) * 0.05;
      secR.target = -whip * 0.025 - Math.sin(t * 2.4 + 0.5) * 0.05;
      tail.target =
        Math.sin(t * (isHappy ? 7.5 : isAi ? 4.8 : 2.5)) * (isHappy ? 0.34 : 0.18) -
        whip * 0.02;
      lantern.target = Math.sin(t * 2.4) * 0.14 + (isAi ? Math.sin(t * 5.2) * 0.12 : 0);

      if (!p.reduceMotion) {
        stepSpring(secL, dt);
        stepSpring(secR, dt);
        stepSpring(tail, dt);
        stepSpring(lantern, dt);
      }

      // Load images map for current variant
      const urls = PART_URLS[p.variant];
      const pack: Record<string, HTMLImageElement> = {};
      for (const [k, u] of Object.entries(urls)) {
        pack[k] = getPartImage(u);
      }

      // Normalize art coordinates (authored for ~115px height) cleanly to requested p.size
      const s = p.size / 114;
      const cx = cssW / 2;
      const rimY = cssH - 6 * s;

      ctx.save();
      ctx.translate(cx, rimY);
      ctx.scale(s, s);

      if (p.variant === 'dewdrop') {
        const bodyW = 104;
        const bodyH = 128;
        const yOff = isHappy ? 0 : 8;
        ctx.save();
        ctx.translate(0, yOff);

        // Twin sprout leaves
        const tipX = whip;
        const tipY = -bodyH + 10;
        if (isReady(pack.sproutL)) {
          ctx.save();
          ctx.translate(tipX - 6, tipY);
          ctx.rotate(-0.18 + secL.v);
          ctx.drawImage(pack.sproutL, -46, -36, 52, 44);
          ctx.restore();
        }
        if (isReady(pack.sproutR)) {
          ctx.save();
          ctx.translate(tipX + 6, tipY);
          ctx.rotate(0.16 + secR.v);
          ctx.drawImage(pack.sproutR, -6, -36, 52, 44);
          ctx.restore();
        }

        // Raised / waving arms
        if (isHappy) {
          if (isReady(pack.armL)) {
            ctx.save();
            ctx.translate(-40 + whip * 0.28, -54);
            ctx.rotate(-0.18 + Math.sin(t * 15) * 0.16);
            ctx.drawImage(pack.armL, -34, -22, 44, 34);
            ctx.restore();
          }
          if (isReady(pack.armR)) {
            ctx.save();
            ctx.translate(40 + whip * 0.28, -54);
            ctx.rotate(0.18 - Math.sin(t * 15) * 0.16);
            ctx.drawImage(pack.armR, -10, -22, 44, 34);
            ctx.restore();
          }
        } else if (isAi && isReady(pack.armL)) {
          ctx.save();
          ctx.translate(-40 + whip * 0.22, -50);
          ctx.rotate(-0.12 + Math.sin(t * 10.5) * 0.3);
          ctx.drawImage(pack.armL, -34, -22, 44, 34);
          ctx.restore();
        }

        if (isReady(pack.body)) {
          drawSoftBody(pack.body, bodyW, bodyH, whip, breathe * 0.015);
        }

        // Face with gentle pointer parallax
        ctx.save();
        ctx.translate(whip * 0.35 + p.lookX * 5.5, -bodyH * 0.48 + p.lookY * 3.5);
        if (isReady(pack.blush)) {
          ctx.globalAlpha = isHappy ? 0.95 : 0.78;
          ctx.drawImage(pack.blush, -38, 6, 76, 22);
          ctx.globalAlpha = 1;
        }
        ctx.save();
        ctx.translate(0, -10);
        drawEyes(pack, 66, 25, isHappy, isSleepy, blinkT);
        ctx.restore();
        const mouthImg = isHappy ? pack.mouthOpen : pack.mouthSmile;
        if (isReady(mouthImg)) {
          ctx.drawImage(mouthImg, -13, 6, 26, isHappy ? 18 : 15);
        }
        ctx.restore();

        // Neatly perched round hands on capsule rim
        if (!isHappy && !p.dndHidden) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-68, -28, 136, 28);
          ctx.clip();
          if (!isAi && isReady(pack.handL)) {
            ctx.save();
            ctx.translate(-26, -6);
            ctx.rotate(-0.04 + breathe * 0.015);
            ctx.drawImage(pack.handL, -14, -10, 28, 20);
            ctx.restore();
          }
          if (isReady(pack.handR)) {
            ctx.save();
            ctx.translate(26, -6);
            ctx.rotate(0.04 - breathe * 0.015);
            ctx.drawImage(pack.handR, -14, -10, 28, 20);
            ctx.restore();
          }
          ctx.restore();
        }
        ctx.restore();
      } else if (p.variant === 'cat') {
        const bodyW = 114;
        const bodyH = 114;
        const yOff = isHappy ? 0 : isSleepy ? 12 : 8;
        ctx.save();
        ctx.translate(0, yOff);

        // 1. Wagging striped tabby tail behind body
        if (isReady(pack.tail)) {
          ctx.save();
          ctx.translate(40, -18);
          ctx.rotate(tail.v);
          ctx.drawImage(pack.tail, -14, -64, 52, 70);
          ctx.restore();
        }

        // 2. Waving / cheering tabby arms
        if (isHappy) {
          if (isReady(pack.armL)) {
            ctx.save();
            ctx.translate(-34 + whip * 0.25, -34);
            ctx.rotate(-0.08 + Math.sin(t * 14) * 0.14);
            ctx.drawImage(pack.armL, -38, -32, 46, 52);
            ctx.restore();
          }
          if (isReady(pack.armR)) {
            ctx.save();
            ctx.translate(34 + whip * 0.25, -34);
            ctx.rotate(0.08 - Math.sin(t * 14) * 0.14);
            ctx.drawImage(pack.armR, -8, -32, 46, 52);
            ctx.restore();
          }
        } else if (isAi && isReady(pack.armL)) {
          ctx.save();
          ctx.translate(-34 + whip * 0.2, -32);
          ctx.rotate(-0.04 + Math.sin(t * 9.5) * 0.26);
          ctx.drawImage(pack.armL, -38, -32, 46, 52);
          ctx.restore();
        }

        // 3. Independent twitching ears snugly tucked into forehead
        const headTopX = whip * 0.8;
        const headTopY = -bodyH + 25;
        if (isReady(pack.earL)) {
          ctx.save();
          ctx.translate(headTopX - 29, headTopY);
          ctx.rotate(-0.24 + secL.v * 0.75);
          ctx.drawImage(pack.earL, -21, -30, 40, 40);
          ctx.restore();
        }
        if (isReady(pack.earR)) {
          ctx.save();
          ctx.translate(headTopX + 29, headTopY);
          ctx.rotate(0.24 + secR.v * 0.75);
          ctx.drawImage(pack.earR, -19, -30, 40, 40);
          ctx.restore();
        }

        // 4. Soft-body kitten head & torso
        if (isReady(pack.body)) {
          drawSoftBody(pack.body, bodyW, bodyH, whip * 0.8, breathe * 0.014);
        }

        // 5. Face
        ctx.save();
        ctx.translate(whip * 0.45 + p.lookX * 5.5, -bodyH * 0.5 + p.lookY * 3.5);
        if (isReady(pack.blush)) {
          ctx.globalAlpha = isHappy ? 0.94 : 0.72;
          ctx.drawImage(pack.blush, -40, 4, 80, 22);
          ctx.globalAlpha = 1;
        }
        ctx.save();
        ctx.translate(0, -10);
        drawEyes(pack, 66, 27, isHappy, isSleepy, blinkT);
        ctx.restore();
        const mouthImg = isHappy ? pack.mouthOpen : pack.mouthSmile;
        if (isReady(mouthImg)) {
          ctx.drawImage(mouthImg, -15, 4, 30, isHappy ? 20 : 17);
        }
        ctx.restore();
        ctx.restore();

        // 6. Rim-clipped perched white paws (never hang below capsule rim & hidden in DND!)
        if (!isHappy && !p.dndHidden) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-72, -30, 144, 30);
          ctx.clip();
          if (!isAi && isReady(pack.pawL)) {
            ctx.save();
            ctx.translate(-28, -7);
            ctx.rotate(-0.04 + breathe * 0.015);
            ctx.drawImage(pack.pawL, -14, -10, 28, 20);
            ctx.restore();
          }
          if (isReady(pack.pawR)) {
            ctx.save();
            ctx.translate(28, -7);
            ctx.rotate(0.04 - breathe * 0.015);
            ctx.drawImage(pack.pawR, -14, -10, 28, 20);
            ctx.restore();
          }
          ctx.restore();
        }
      } else {
        // Ata (Sea Otter with glowing lantern & AI flag)
        const bodyW = 98;
        const bodyH = 124;
        const showFlag = isAi || isHappy;
        ctx.save();
        ctx.translate(0, 4);

        if (isReady(pack.tail)) {
          ctx.save();
          ctx.translate(32, -16);
          ctx.rotate(tail.v * 0.85);
          ctx.drawImage(pack.tail, -8, -30, 44, 48);
          ctx.restore();
        }

        // Left arm + swinging vintage glowing brass lantern
        const lArmX = -36 + whip * 0.22;
        const lArmY = -50;
        ctx.save();
        ctx.translate(lArmX, lArmY);
        ctx.rotate(0.08 + lantern.v * 0.25);
        if (isReady(pack.armL)) ctx.drawImage(pack.armL, -28, -13, 36, 26);
        ctx.save();
        ctx.translate(-22, 0);
        ctx.rotate(lantern.v);
        const flicker = 0.88 + Math.sin(t * 11) * 0.1;
        const glow = ctx.createRadialGradient(0, 18, 2, 0, 18, 28 * flicker);
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
        glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 18, 28 * flicker, 0, Math.PI * 2);
        ctx.fill();
        if (isReady(pack.lantern)) ctx.drawImage(pack.lantern, -18, -2, 36, 48);
        ctx.restore();
        ctx.restore();

        // Right arm + AI flag
        const rArmX = 36 + whip * 0.22;
        const rArmY = -50;
        ctx.save();
        ctx.translate(rArmX, rArmY);
        const flagRot = showFlag
          ? -0.34 + Math.sin(t * (isHappy ? 13 : 6.2)) * 0.16
          : 0.14 - breathe * 0.04;
        ctx.rotate(flagRot);
        if (isReady(pack.armR)) ctx.drawImage(pack.armR, -8, -13, 36, 26);
        if (showFlag && isReady(pack.flag)) {
          ctx.save();
          ctx.translate(22, -4);
          ctx.rotate(0.18 + Math.sin(t * 8) * 0.08);
          ctx.drawImage(pack.flag, -12, -56, 48, 62);
          ctx.restore();
        }
        ctx.restore();

        if (isReady(pack.body)) {
          drawSoftBody(pack.body, bodyW, bodyH, whip * 0.65, breathe * 0.013);
        }

        // Face
        ctx.save();
        ctx.translate(whip * 0.35 + p.lookX * 5.0, -bodyH * 0.64 + p.lookY * 3.0);
        if (isReady(pack.blush)) {
          ctx.globalAlpha = isHappy ? 0.94 : 0.72;
          ctx.drawImage(pack.blush, -36, 8, 72, 20);
          ctx.globalAlpha = 1;
        }
        ctx.save();
        ctx.translate(0, -6);
        drawEyes(pack, 60, 22, isHappy, isSleepy, blinkT);
        ctx.restore();
        const mouthImg = isHappy ? pack.mouthOpen : pack.mouthSmile;
        if (isReady(mouthImg)) {
          ctx.drawImage(mouthImg, -14, 10, 28, isHappy ? 19 : 16);
        }
        ctx.restore();
        ctx.restore();
      }

      ctx.restore();

      if (!p.reduceMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const handleVisibility = () => {
      if (!document.hidden && !propsRef.current.reduceMotion && !rafId) {
        lastMs = performance.now();
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reduceMotion, variant]);

  const cssW = Math.round(size * 1.62);
  const cssH = Math.round(size * 1.54);

  return (
    <span
      data-testid={`${variant}-3d-sprite`}
      className="relative inline-flex items-end justify-center w-full h-full overflow-visible pointer-events-none select-none"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none select-none block"
        style={{
          width: `${cssW}px`,
          height: `${cssH}px`,
          maxWidth: 'none',
          flexShrink: 0,
          marginBottom: '-2px',
          filter: filterStyle,
        }}
      />
    </span>
  );
};
