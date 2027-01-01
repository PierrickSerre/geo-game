// Celebration: confetti in the shape of departments, thrown from both sides of the screen.
import { animate, prefersReducedMotion } from './animation.js';
import { fitToFrame } from './geo.js';
import { resample } from './score.js';

const DURATION = 3600; // in milliseconds
const FADE = 0.2;      // the last part of it
const COLORS = ['#9ed463', '#74b650', '#ffc93d', '#8be3ef', '#cf9bff', '#ff8a75', '#ffffff'];
const SHAPE_COUNT = 14; // different departments in one throw
const DRAG = 1.9;
const FALL = 210; // final speed, in pixels per second

let stop = () => {};

const between = (min, max) => min + Math.random() * (max - min);

// Position of a piece after the given time, in seconds: thrown, slowed down by the air, then falling.
export function positionAt({ x, y, speedX, speedY }, time) {
  const slowed = (1 - Math.exp(-DRAG * time)) / DRAG;
  return [x + speedX * slowed, y + FALL * time + (speedY - FALL) * slowed];
}

function throwPieces(width, height, shapes) {
  const small = width < 640;
  return Array.from({ length: small ? 60 : 130 }, (_, i) => {
    const left = i % 2 === 0;
    return {
      x: left ? -20 : width + 20,
      y: height * between(0.7, 0.85),
      speedX: width * between(0.1, 1.15) * (left ? 1 : -1), // up to just past the middle
      speedY: -height * between(1.3, 2.9),
      shape: shapes[i % shapes.length],
      color: COLORS[i % COLORS.length],
      size: between(14, 28) * (small ? 1 : 1.25),
      turn: between(-4, 4),  // radians per second
      flip: between(3, 8),
      phase: between(0, 6),
    };
  });
}

export function stopCelebration() {
  stop();
}

export function celebrate(departments) {
  stop();
  if (prefersReducedMotion()) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const { innerWidth: width, innerHeight: height } = window;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = width * scale;
  canvas.height = height * scale;
  document.body.append(canvas);

  const shapes = Array.from({ length: SHAPE_COUNT }, () => {
    const { outline } = departments[Math.floor(Math.random() * departments.length)];
    const [points] = fitToFrame([resample(outline, 40)], 0);
    const path = new Path2D();
    for (const [x, y] of points) path.lineTo(x - 0.5, y - 0.5);
    path.closePath();
    return path;
  });
  const pieces = throwPieces(width, height, shapes);

  const cancel = animate(DURATION, (progress) => {
    const time = (progress * DURATION) / 1000;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = Math.min(1, (1 - progress) / FADE);
    for (const piece of pieces) {
      const [x, y] = positionAt(piece, time);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(piece.phase + piece.turn * time);
      ctx.scale(piece.size, piece.size * Math.cos(piece.phase + piece.flip * time)); // turns over
      ctx.fillStyle = piece.color;
      ctx.fill(piece.shape);
      ctx.restore();
    }
    if (progress === 1) stop();
  });
  stop = () => {
    stop = () => {};
    cancel();
    canvas.remove();
  };
}
