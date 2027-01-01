// Drawing area: captures an outline in a single stroke, with a mouse or a finger.
import { animate, easeOut } from './animation.js';

// Points are stored between 0 and 1 (fraction of the side of the canvas, which is square), so the
// drawing survives a resize or a screen rotation.
const MIN_DISTANCE = 0.003; // minimum distance between two recorded points
const MIN_SIZE = 0.08;    // below this, the stroke is ignored (click, slip)
const LINE_WIDTH = 4;        // in CSS pixels
const REFRAME_DURATION = 450; // the drawing moves into place, in milliseconds
const REVEAL_DURATION = 1100; // then the real outline is drawn

// Possible states, passed to onChange: 'empty', 'drawing', 'done', 'too-small' (stroke ignored,
// area cleared)
export function createDrawingArea(canvas, onChange = () => {}) {
  const ctx = canvas.getContext('2d');
  const style = getComputedStyle(canvas);
  let points = [];
  let model = null;   // outline shown under the drawing, or null
  let rival = null;  // opponent's drawing in a duel, or null
  let modelProgress = 1; // share of the model already drawn, from 0 to 1
  let state = 'empty';
  let pointer = null; // id of the finger or mouse currently drawing
  let cancel = () => {}; // stops the running animation

  function setState(newState) {
    state = newState;
    render();
    onChange(state);
  }

  function render() {
    const side = canvas.clientWidth;
    if (side === 0) return; // hidden canvas: rendered again as soon as it reappears
    const scale = canvas.width / side;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, side, side);
    if (model && modelProgress > 0) {
      const visible = model.slice(0, Math.ceil(model.length * modelProgress));
      strokeOutline(visible, '--model', modelProgress === 1);
    }
    if (rival && modelProgress === 1) strokeOutline(rival, '--rival', true);
    if (points.length > 0) strokeOutline(points, '--trace', state === 'done');
    if (state === 'drawing') markStart();
  }

  // color: CSS variable of the stroke; the fill uses the same name with a "-fill" suffix.
  function strokeOutline(outline, color, closed) {
    const side = canvas.clientWidth;
    ctx.beginPath();
    for (const [x, y] of outline) ctx.lineTo(x * side, y * side);
    if (closed) {
      ctx.closePath();
      ctx.fillStyle = style.getPropertyValue(`${color}-fill`);
      ctx.fill();
    }
    ctx.strokeStyle = style.getPropertyValue(color);
    ctx.lineWidth = LINE_WIDTH;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Marks the starting point, to help close the shape.
  function markStart() {
    const side = canvas.clientWidth;
    ctx.beginPath();
    ctx.arc(points[0][0] * side, points[0][1] * side, LINE_WIDTH * 1.75, 0, 2 * Math.PI);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.stroke();
  }

  // Matches the canvas resolution to its size and to the screen density.
  function resize() {
    const side = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
    if (side === 0) return; // hidden canvas
    if (canvas.width !== side || canvas.height !== side) {
      canvas.width = side;
      canvas.height = side;
    }
    render();
  }

  function addPoint(event) {
    const frame = canvas.getBoundingClientRect();
    // A stroke leaving the frame follows its edge.
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const x = clamp((event.clientX - frame.left) / frame.width);
    const y = clamp((event.clientY - frame.top) / frame.height);
    const last = points.at(-1);
    if (last && Math.hypot(x - last[0], y - last[1]) < MIN_DISTANCE) return;
    points.push([x, y]);
  }

  function isTooSmall() {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    return points.length < 3 || Math.max(width, height) < MIN_SIZE;
  }

  function endStroke() {
    pointer = null;
    if (isTooSmall()) {
      points = [];
      setState('too-small');
    } else {
      setState('done');
    }
  }

  // Turns off native touch gestures: otherwise Chrome may ignore the first tap on a button after a
  // quick stroke.
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    // One stroke, one finger, main mouse button. Nothing while a model is shown.
    if (state === 'done' || model || pointer !== null || !e.isPrimary || e.button !== 0) return;
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer); // follows the stroke even outside the canvas
    points = [];
    addPoint(e);
    setState('drawing');
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    // Intermediate positions grouped by the browser: a more faithful stroke.
    const group = e.getCoalescedEvents?.() ?? [];
    for (const position of group.length > 0 ? group : [e]) addPoint(position);
    render();
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return;
    addPoint(e);
    endStroke();
  });

  // Gesture interrupted by the system (call, notification...): start over.
  canvas.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pointer) reset();
  });

  function reset() {
    cancel();
    pointer = null;
    points = [];
    model = null;
    rival = null;
    setState('empty');
  }

  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize); // screen density change
  resize();

  return {
    reset,
    // Time is up: closes the stroke being drawn. Returns false when there is no valid drawing.
    finish() {
      if (pointer !== null) endStroke();
      return state === 'done';
    },
    // Shows an outline, with the opponent's drawing if any, and blocks drawing until reset().
    show(outline, rivalTrace = null) {
      points = [];
      model = outline;
      rival = rivalTrace;
      modelProgress = 1;
      render();
    },
    // Slides the drawing from its original position to its reframed one, then draws the real
    // outline. Coordinates between 0 and 1; start and trace have the same number of points. In a
    // duel, the opponent's drawing appears at the end. reset() clears everything.
    reveal(start, trace, trueOutline, rivalTrace = null) {
      points = start;
      rival = rivalTrace;
      model = trueOutline;
      modelProgress = 0;
      cancel = animate(REFRAME_DURATION, (t) => {
        const p = easeOut(t);
        points = trace.map(([x, y], i) => [
          start[i][0] + (x - start[i][0]) * p,
          start[i][1] + (y - start[i][1]) * p,
        ]);
        render();
        if (t < 1) return;
        cancel = animate(REVEAL_DURATION, (progress) => {
          modelProgress = progress;
          render();
        });
      });
    },
    // Copy of the outline [[x, y], ...], without repeating the first point at the end.
    getOutline: () => points.map((p) => [...p]),
  };
}
