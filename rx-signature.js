/**
 * Signing dialog.
 *
 * Strokes are kept as points, not pixels. When the user accepts, they are drawn
 * again as smooth curves at print resolution, so the size of the screen or of
 * the handwriting never limits the sharpness of the exported signature.
 */
(function () {
  'use strict';

  // Pen radius in exported-page pixels, and the box the signature is fitted in.
  const PEN = { min: 0.75, max: 2 };
  const BOX = { width: 340, height: 178 };
  const OUTPUT = 1160; // longest side of the finished image
  const MIN_INK = 40; // width + height in screen pixels; anything less is a stray touch

  function inkBounds(strokes) {
    const points = strokes.flatMap((stroke) => stroke.points);
    if (!points.length) return null;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  }

  const mix = (a, b, share) => a + (b - a) * share;

  /** Even out the jitter of the touch screen, keeping the ends in place. */
  function smooth(values) {
    return values.map((value, i) => (
      i === 0 || i === values.length - 1 ? value : (values[i - 1] + 2 * value + values[i + 1]) / 4
    ));
  }

  /** Pen radius at each point: a faster pen leaves a thinner line. */
  function radii(points) {
    let radius = (PEN.min + PEN.max) / 2;
    const raw = points.map((point, i) => {
      if (i > 0) {
        const before = points[i - 1];
        const speed = Math.hypot(point.x - before.x, point.y - before.y) / Math.max(1, point.time - before.time);
        radius = mix(radius, Math.max(PEN.min, PEN.max / (1 + speed)), 0.3);
      }
      return radius;
    });
    return smooth(smooth(raw));
  }

  /** Draw one stroke as a smooth curve (Catmull-Rom) through its points. */
  function drawStroke(ctx, points, toCanvas, penScale) {
    const radius = radii(points);
    const xs = smooth(smooth(points.map((point) => point.x)));
    const ys = smooth(smooth(points.map((point) => point.y)));
    const path = points.map((_, i) => ({ ...toCanvas(xs[i], ys[i]), r: radius[i] * penScale }));
    const dot = ({ x, y, r }) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    dot(path[0]);
    for (let i = 0; i < path.length - 1; i += 1) {
      const b = path[i];
      const c = path[i + 1];
      const a = path[i - 1] || b;
      const d = path[i + 2] || c;
      const curve = (p0, p1, p2, p3, t) => 0.5 * (
        2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t
      );
      const steps = Math.max(1, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y)));
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        dot({ x: curve(a.x, b.x, c.x, d.x, t), y: curve(a.y, b.y, c.y, d.y, t), r: mix(b.r, c.r, t) });
      }
    }
  }

  /** Draw the strokes at print resolution. Returns null if there is too little ink. */
  function toImage(strokes) {
    const bounds = inkBounds(strokes);
    if (!bounds || bounds.width + bounds.height < MIN_INK) return null;
    const penScale = Math.max(bounds.width / BOX.width, bounds.height / BOX.height);
    const margin = PEN.max * penScale * 2;
    const width = bounds.width + margin * 2;
    const height = bounds.height + margin * 2;
    const scale = OUTPUT / Math.max(width, height);

    // Drawn at twice the size and then reduced, which gives soft, even edges.
    const large = document.createElement('canvas');
    large.width = Math.ceil(width * scale * 2);
    large.height = Math.ceil(height * scale * 2);
    const ctx = large.getContext('2d');
    const toCanvas = (x, y) => ({
      x: (x - bounds.left + margin) * scale * 2,
      y: (y - bounds.top + margin) * scale * 2
    });
    for (const stroke of strokes) {
      if (stroke.points.length) drawStroke(ctx, stroke.points, toCanvas, penScale * scale * 2);
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(large.width / 2);
    canvas.height = Math.ceil(large.height / 2);
    canvas.getContext('2d').drawImage(large, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/png');
    large.width = 0; // iOS caps total canvas memory
    canvas.width = 0;
    return url;
  }

  /** Ask for a signature. Resolves with a PNG data URL, or null if cancelled. */
  function open() {
    return new Promise((resolve) => {
      const dialog = document.getElementById('tpl-signature-dialog').content.firstElementChild.cloneNode(true);
      const field = (name) => dialog.querySelector(`[data-field="${name}"]`);
      const canvas = field('pad');
      const message = field('message');
      const hint = message.textContent;
      let result = null;
      let size = null;

      document.body.appendChild(dialog);
      dialog.showModal();
      document.documentElement.classList.add('signing');
      const pad = new window.SignaturePad(canvas, { minWidth: PEN.min, maxWidth: PEN.max, minDistance: 2, throttle: 0 });

      const update = () => {
        const empty = pad.toData().length === 0;
        field('guide').hidden = !empty;
        for (const name of ['undo', 'clear', 'save']) field(name).disabled = empty;
      };

      // Match the canvas to the screen; keep the strokes if the phone is turned.
      const fit = () => {
        const { width, height } = canvas.getBoundingClientRect();
        if (!width || !height || (size && size.width === width && size.height === height)) return;
        const ratio = Math.max(window.devicePixelRatio || 1, 2);
        const strokes = pad.toData();
        const scale = size ? Math.min(width / size.width, height / size.height) : 1;
        const left = size ? (width - size.width * scale) / 2 : 0;
        const top = size ? (height - size.height * scale) / 2 : 0;
        size = { width, height };
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        canvas.getContext('2d').scale(ratio, ratio);
        pad.fromData(strokes.map((stroke) => ({
          ...stroke,
          points: stroke.points.map((point) => ({ ...point, x: point.x * scale + left, y: point.y * scale + top }))
        })));
      };
      const observer = new ResizeObserver(fit);
      observer.observe(canvas);
      fit();
      update();

      pad.addEventListener('beginStroke', () => {
        message.textContent = hint;
        field('guide').hidden = true;
      });
      pad.addEventListener('endStroke', update);
      field('undo').addEventListener('click', () => {
        pad.fromData(pad.toData().slice(0, -1));
        update();
      });
      field('clear').addEventListener('click', () => {
        pad.clear();
        update();
      });
      field('cancel').addEventListener('click', () => dialog.close());
      field('save').addEventListener('click', () => {
        result = toImage(pad.toData());
        if (result) dialog.close();
        else message.textContent = 'That is too small to be a signature. Please sign again.';
      });
      dialog.addEventListener('close', () => {
        observer.disconnect();
        pad.off();
        document.documentElement.classList.remove('signing');
        dialog.remove();
        resolve(result);
      });
    });
  }

  window.RxSignature = { open };
})();
