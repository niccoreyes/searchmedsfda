/**
 * Prescription page layout and export.
 *
 * One layout definition for PNG and Print/PDF: a fixed 1545 x 1999 page (Letter
 * proportions). Static elements are positioned by data attributes in
 * #tpl-rx-page; text is placed by baseline, in page pixels.
 */
(function () {
  'use strict';

  const PAGE = { width: 1545, height: 1999 };
  const EXPORT_SCALE = 2;
  const FONT = {
    head: { family: 'RxHead', weight: 900 },
    sans: { family: 'RxSans', weight: 400 },
    bold: { family: 'RxSans', weight: 700 },
    body: { family: 'RxBody', weight: 400 }
  };
  const BODY = { size: 43.8, pitch: 62.4, left: 172, right: 1381, firstBaseline: 719 };
  const WIDTH = BODY.right - BODY.left;
  const CLINIC_SHIFT = 42;
  // Signature ink box: centred on the signature block, bottom overlapping the name.
  const SIG = { centre: 1143, maxWidth: 340, maxHeight: 178, overlap: 35 };

  // ==================== Fonts ====================

  const fontFiles = new Map(); // url -> promise of the file, shared by screen and PNG
  let fontsPromise = null;
  let fontCssPromise = null;

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** Download a font once, retrying because mobile connections drop requests. */
  function fontFile(url) {
    if (!fontFiles.has(url)) {
      const download = async () => {
        for (let attempt = 0; ; attempt += 1) {
          try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Font not available: ${url}`);
            return await response.blob();
          } catch (error) {
            if (attempt >= 3) throw error;
            await wait(250 * 2 ** attempt);
          }
        }
      };
      fontFiles.set(url, download().catch((error) => {
        fontFiles.delete(url); // the next export starts afresh
        throw error;
      }));
    }
    return fontFiles.get(url);
  }

  function loadFonts() {
    if (!fontsPromise) {
      fontsPromise = Promise.all(window.RX_FONT_FACES.map(async ([family, weight, url, unicodeRange]) => {
        const data = await (await fontFile(url)).arrayBuffer();
        return new FontFace(family, data, { weight, unicodeRange }).load();
      })).then((faces) => faces.forEach((face) => document.fonts.add(face))).catch((error) => {
        fontsPromise = null;
        throw error;
      });
    }
    return fontsPromise;
  }

  function readAsDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  /** @font-face rules with inlined files, so the PNG never depends on installed fonts. */
  function fontEmbedCss() {
    if (!fontCssPromise) {
      fontCssPromise = Promise.all(window.RX_FONT_FACES.map(async ([family, weight, url, range]) => {
        const data = await readAsDataURL(await fontFile(url));
        return `@font-face{font-family:"${family}";font-weight:${weight};unicode-range:${range};src:url(${data}) format("woff2");}`;
      })).then((rules) => rules.join('\n')).catch((error) => {
        fontCssPromise = null;
        throw error;
      });
    }
    return fontCssPromise;
  }

  // ==================== Text measuring and placement ====================

  const measureCtx = document.createElement('canvas').getContext('2d');

  function measure(text, font, size) {
    measureCtx.font = `${font.weight} ${size}px "${font.family}"`;
    return measureCtx.measureText(text).width;
  }

  /** Largest size not above `size` at which `text` fits `maxWidth` on one line. */
  function fitSize(text, font, size, maxWidth) {
    const width = measure(text, font, size);
    return width > maxWidth ? (size * maxWidth * 0.99) / width : size;
  }

  /** Split at the space that gives the most even halves; null when there is no space. */
  function splitInTwo(text, font) {
    const words = text.split(/\s+/);
    let best = null;
    for (let i = 1; i < words.length; i += 1) {
      const halves = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const widest = Math.max(...halves.map((half) => measure(half, font, 30)));
      if (!best || widest < best.widest) best = { halves, widest };
    }
    return best && best.halves;
  }

  /** Position an element so that its single text line sits on `baseline`. */
  function place(el, { x, baseline, width, align = 'left', font, size }) {
    measureCtx.font = `${font.weight} ${size}px "${font.family}"`;
    const metrics = measureCtx.measureText('H');
    const ascent = metrics.fontBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent;
    const lineHeight = Math.ceil(ascent + descent);
    const boxWidth = width || Math.ceil(measure(el.textContent, font, size)) + 4;
    const left = align === 'center' ? x - boxWidth / 2 : align === 'right' ? x - boxWidth : x;

    Object.assign(el.style, {
      left: `${left}px`,
      top: `${baseline - ascent - (lineHeight - ascent - descent) / 2}px`,
      width: `${boxWidth}px`,
      lineHeight: `${lineHeight}px`,
      textAlign: align,
      fontFamily: `"${font.family}"`,
      fontWeight: String(font.weight),
      fontSize: `${size}px`
    });
  }

  function addText(page, text, options, className = '') {
    const el = document.createElement('div');
    el.className = `pg-text ${className}`.trim();
    el.textContent = text;
    const size = options.maxWidth
      ? fitSize(text, options.font, options.size, options.maxWidth)
      : options.size;
    place(el, { ...options, size, width: options.width || options.maxWidth });
    page.appendChild(el);
    return el;
  }

  /** Wrap to `width`; every character is kept, over-long words break across lines. */
  function wrap(text, width, firstWidth = width) {
    const lines = [];
    let line = '';
    const limit = () => (lines.length ? width : firstWidth);
    const fits = (value) => measure(value, FONT.body, BODY.size) <= limit();
    const push = () => {
      lines.push(line.trimEnd());
      line = '';
    };

    String(text).split(/\r?\n/).forEach((paragraph, index) => {
      if (index > 0) push();
      for (let token of paragraph.split(/(\s+)/).filter(Boolean)) {
        if (fits(line + token)) {
          line += token;
          continue;
        }
        if (/^\s+$/.test(token)) continue;
        if (line.trim()) push();
        while (!fits(token) && token.length > 1) {
          const chars = Array.from(token);
          let count = chars.length - 1;
          while (count > 1 && !fits(chars.slice(0, count).join(''))) count -= 1;
          line = chars.slice(0, count).join('');
          push();
          token = chars.slice(count).join('');
        }
        line += token;
      }
    });
    push();
    return lines;
  }

  // ==================== Content ====================

  function medicineBlock(item) {
    const name = item.genericName && item.brandName
      ? `${item.genericName} (${item.brandName})`
      : item.genericName || item.brandName;
    const dose = [item.strength, item.form].filter(Boolean).join(' ');
    const qty = item.qty ? (item.qty.startsWith('#') ? item.qty : `#${item.qty}`) : '';
    const gap = 24;
    const qtyWidth = qty ? measure(qty, FONT.body, BODY.size) + gap : 0;
    const full = [name, dose].filter(Boolean).join(' ');
    const longQty = qtyWidth > WIDTH / 2;
    const reserved = longQty ? 0 : qtyWidth;
    const lines = [];

    if (measure(full, FONT.body, BODY.size) <= WIDTH - reserved) {
      lines.push({ text: full });
    } else {
      wrap(name, WIDTH, WIDTH - reserved).forEach((text) => lines.push({ text }));
      if (dose) wrap(dose, WIDTH).forEach((text) => lines.push({ text }));
    }

    if (qty && longQty) {
      wrap(qty, WIDTH).forEach((text) => lines.push({ right: text }));
    } else if (qty) {
      lines[0].right = qty;
    }

    if (item.sig) wrap(`Sig. ${item.sig}`, WIDTH).forEach((text) => lines.push({ text }));

    return { title: name, lines };
  }

  /** Greedy page breaking: a block is split only if it cannot fit a page on its own. */
  function paginate(blocks, capacity) {
    const pages = [[]];
    let used = 0;
    const newPage = () => {
      pages.push([]);
      used = 0;
    };
    const put = (line) => {
      pages[pages.length - 1].push({ ...line, row: used });
      used += 1;
    };

    for (const block of blocks) {
      const gap = used ? 1 : 0;
      if (used + gap + block.lines.length <= capacity) {
        used += gap;
        block.lines.forEach(put);
        continue;
      }
      if (used) newPage();
      if (block.lines.length <= capacity) {
        block.lines.forEach(put);
        continue;
      }
      const heading = block.title ? wrap(`${block.title} (continued)`, WIDTH).slice(0, 2) : [];
      block.lines.forEach((line) => {
        if (used >= capacity) {
          newPage();
          heading.forEach((text) => put({ text }));
        }
        put(line);
      });
    }
    return pages;
  }

  function formatDate(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (match) return `${match[2]}/${match[3]}/${match[1]}`;
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${pad(now.getMonth() + 1)}/${pad(now.getDate())}/${now.getFullYear()}`;
  }

  function signatureBlock(data) {
    const licences = [
      data.prc && `LIC NO:  ${data.prc}`,
      data.ptr && `PTR: ${data.ptr}`,
      data.s2 && `S2: ${data.s2}`
    ].filter(Boolean);
    const baselines = [1776, 1817, 1858].slice(3 - licences.length);
    const nameBaseline = licences.length ? baselines[0] - 35 : 1858;
    return { licences, baselines, nameBaseline, bottom: nameBaseline + SIG.overlap };
  }

  function signatureRect(signature, block) {
    const scale = Math.min(SIG.maxWidth / signature.width, SIG.maxHeight / signature.height);
    const width = Math.round(signature.width * scale);
    const height = Math.round(signature.height * scale);
    return { x: Math.round(SIG.centre - width / 2), y: block.bottom - height, width, height };
  }

  // ==================== Page building ====================

  function buildPage(data, block, shift) {
    const sheet = document.getElementById('tpl-rx-page').content.firstElementChild.cloneNode(true);
    const page = sheet.querySelector('.pg');

    page.querySelectorAll('[data-baseline]').forEach((el) => {
      const moved = el.hasAttribute('data-shift') ? shift : 0;
      place(el, {
        x: Number(el.dataset.x),
        baseline: Number(el.dataset.baseline) + moved,
        align: el.dataset.align,
        font: FONT[el.dataset.font],
        size: Number(el.dataset.size)
      });
    });
    page.querySelectorAll('[data-y]').forEach((el) => {
      el.style.top = `${Number(el.dataset.y) + (el.hasAttribute('data-shift') ? shift : 0)}px`;
    });

    const centred = (text, baseline, font, size) => {
      if (text) addText(page, text, { x: 772, baseline, align: 'center', font, size, maxWidth: 1234 });
    };
    centred(data.docName.toUpperCase(), 141, FONT.head, 76);
    centred(data.specialty.toUpperCase(), 202, FONT.head, 60.5);
    centred(data.clinic, 255, FONT.sans, 40.6);
    centred(data.clinicAddr, 257 + shift, FONT.sans, 40.6);
    centred([data.email, data.phone].filter(Boolean).join(' | '), 299 + shift, FONT.bold, 31.4);

    const value = (text, x, width, baseline) => {
      if (!text) return;
      const options = { x, align: 'center', font: FONT.body, maxWidth: width };
      const halves = fitSize(text, FONT.body, 40, width) < 30 ? splitInTwo(text, FONT.body) : null;
      if (!halves) {
        addText(page, text, { ...options, baseline: baseline + shift, size: 40 });
        return;
      }
      // Long names and addresses use two lines above the rule, so they stay readable.
      const size = Math.min(...halves.map((half) => fitSize(half, FONT.body, 30, width)));
      halves.forEach((half, index) => {
        addText(page, half, { ...options, baseline: baseline + shift - 22 + index * 29, size });
      });
    };
    const sex = { male: 'M', female: 'F' }[data.sex.toLowerCase()] || data.sex;
    value(data.ptName, 669.5, 700, 372);
    value([data.ptAge, sex].filter(Boolean).join(' / '), 1291, 212, 372);
    value(data.ptAddr, 669.5, 700, 465);
    value(formatDate(data.date), 1294, 216, 465);

    block.licences.forEach((text, index) => {
      addText(page, text, { x: 1143, baseline: block.baselines[index], align: 'center', font: FONT.sans, size: 30.9, maxWidth: 490 }, 'pg-licence');
    });
    if (data.docName) {
      addText(page, data.docName.toUpperCase(), { x: 1134.5, baseline: block.nameBaseline, align: 'center', font: FONT.sans, size: 30.9, maxWidth: 510 }, 'pg-signer');
    }
    return sheet;
  }

  /**
   * Lay the prescription out into `container`. Fonts must be loaded.
   * Returns one { element, signatureRect } per page.
   */
  function render(container, data, signature) {
    const block = signatureBlock(data);
    const shift = data.clinic ? CLINIC_SHIFT : 0;
    const signatureTop = block.bottom - SIG.maxHeight;
    const firstBaseline = BODY.firstBaseline + shift;
    // Last baseline stays clear of the tallest possible signature.
    const capacity = Math.floor((signatureTop - 30 - firstBaseline) / BODY.pitch) + 1;

    const blocks = data.items
      .map(medicineBlock)
      .filter((entry) => entry.lines.some((line) => line.text || line.right));
    if (data.notes) {
      blocks.push({ title: 'Notes', lines: wrap(`Notes: ${data.notes}`, WIDTH).map((text) => ({ text })) });
    }

    const pages = paginate(blocks, capacity);
    container.replaceChildren();

    return pages.map((lines, index) => {
      const sheet = buildPage(data, block, shift);
      const page = sheet.querySelector('.pg');
      container.appendChild(sheet);

      for (const line of lines) {
        const baseline = firstBaseline + line.row * BODY.pitch;
        const options = { baseline, font: FONT.body, size: BODY.size };
        if (line.text) addText(page, line.text, { ...options, x: BODY.left }, 'pg-line');
        if (line.right) addText(page, line.right, { ...options, x: BODY.right, align: 'right' }, 'pg-qty');
      }

      if (pages.length > 1) {
        addText(page, `Page ${index + 1} of ${pages.length}`, { x: 155, baseline: 1921, font: FONT.sans, size: 28 }, 'pg-number');
      }

      let rect = null;
      if (signature) {
        rect = signatureRect(signature, block);
        const img = document.createElement('img');
        img.className = 'pg-signature';
        img.alt = 'Signature';
        img.src = signature.url;
        Object.assign(img.style, {
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`
        });
        page.appendChild(img);
      }

      return { element: page, signatureRect: rect };
    });
  }

  // ==================== Signature image ====================

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image could not be read'));
      img.src = src;
    });
  }

  function canvasOf(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  const luminance = (p, i) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];

  /** Make the paper of a photographed or scanned signature transparent. */
  function removePaper(pixels, width, height) {
    let minX = width, minY = height, maxX = -1, maxY = -1, opaque = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (pixels[(y * width + x) * 4 + 3] > 200) {
          opaque += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    // Ink on transparency covers little of its bounding box; a photo fills it.
    if (!opaque || opaque < (maxX - minX + 1) * (maxY - minY + 1) * 0.6) return;

    const tile = Math.max(24, Math.round(width / 20));
    for (let top = 0; top < height; top += tile) {
      for (let left = 0; left < width; left += tile) {
        const values = [];
        for (let y = top; y < Math.min(top + tile, height); y += 1) {
          for (let x = left; x < Math.min(left + tile, width); x += 1) {
            const i = (y * width + x) * 4;
            if (pixels[i + 3] > 200) values.push(luminance(pixels, i));
          }
        }
        if (!values.length) continue;
        values.sort((a, b) => a - b);
        const paper = values[Math.floor(values.length * 0.8)];
        if (paper < 110) continue; // dark area: not paper
        for (let y = top; y < Math.min(top + tile, height); y += 1) {
          for (let x = left; x < Math.min(left + tile, width); x += 1) {
            const i = (y * width + x) * 4;
            const keep = Math.max(0, Math.min(1, (paper * 0.85 - luminance(pixels, i)) / (paper * 0.2)));
            pixels[i + 3] = Math.round(pixels[i + 3] * keep);
          }
        }
      }
    }
  }

  /**
   * Enlarge ink that is smaller than its place on the exported page, and firm up
   * the edges, so that a small photo or an older signature does not look blurred.
   */
  function enlarge(ink) {
    const scale = Math.min(
      (SIG.maxWidth * EXPORT_SCALE) / ink.width,
      (SIG.maxHeight * EXPORT_SCALE) / ink.height,
      6
    );
    if (scale < 1.05) return ink;
    const large = canvasOf(Math.round(ink.width * scale), Math.round(ink.height * scale));
    const ctx = large.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(ink, 0, 0, large.width, large.height);
    const image = ctx.getImageData(0, 0, large.width, large.height);
    // The soft edge is about `scale` pixels wide; make it about one pixel.
    for (let i = 3; i < image.data.length; i += 4) {
      image.data[i] = (image.data[i] / 255 - 0.4) * scale * 255 + 0.5 * 255;
    }
    ctx.putImageData(image, 0, 0);
    release(ink);
    return large;
  }

  /**
   * Turn a drawn or uploaded image into a transparent PNG trimmed to its ink.
   * Resolves null when the image holds no usable ink.
   */
  async function prepareSignature(source) {
    const img = typeof source === 'string' ? await loadImage(source) : source;
    const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const work = canvasOf(width, height);
    const ctx = work.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, width, height);
    const image = ctx.getImageData(0, 0, width, height);
    removePaper(image.data, width, height);
    ctx.putImageData(image, 0, 0);

    const columns = new Uint32Array(width);
    const rows = new Uint32Array(height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (image.data[(y * width + x) * 4 + 3] > 40) {
          columns[x] += 1;
          rows[y] += 1;
        }
      }
    }
    // Rows and columns with a single stray pixel are ignored.
    const used = (count) => count > 1;
    const left = columns.findIndex(used);
    const top = rows.findIndex(used);
    if (left < 0 || top < 0) return null;
    let right = width - 1;
    let bottom = height - 1;
    while (!used(columns[right])) right -= 1;
    while (!used(rows[bottom])) bottom -= 1;
    const inkWidth = right - left + 1;
    const inkHeight = bottom - top + 1;
    // A dot or an accidental tap is not a signature.
    if (inkWidth + inkHeight < Math.max(width, height) * 0.06 || Math.max(inkWidth, inkHeight) < 20) return null;

    // Pale ink is darkened so that it stays readable on the exported page.
    for (let i = 0; i < image.data.length; i += 4) {
      const level = luminance(image.data, i);
      if (level > 110) {
        const factor = 110 / level;
        for (let channel = 0; channel < 3; channel += 1) image.data[i + channel] *= factor;
      }
    }
    ctx.putImageData(image, 0, 0);

    const trimmed = canvasOf(inkWidth, inkHeight);
    trimmed.getContext('2d').drawImage(work, left, top, inkWidth, inkHeight, 0, 0, inkWidth, inkHeight);
    const finished = enlarge(trimmed);
    const url = finished.toDataURL('image/png');
    if (!url.startsWith('data:image/png')) throw new Error('Signature could not be encoded');
    const decoded = await loadImage(url);
    if (decoded.decode) await decoded.decode().catch(() => {});
    return { url, width: decoded.width, height: decoded.height, img: decoded };
  }

  // ==================== PNG export ====================

  function release(...canvases) {
    // iOS and Safari cap total canvas memory; drop buffers as soon as possible.
    canvases.forEach((canvas) => { canvas.width = 0; canvas.height = 0; });
  }

  /** True when the signature's ink is really visible in the finished canvas. */
  function signaturePresent(canvas, signature, rect) {
    const [x, y, width, height] = [rect.x, rect.y, rect.width, rect.height].map((value) => value * EXPORT_SCALE);
    // Compare like with like: both sides are drawn at export size, then reduced.
    const reference = canvasOf(width, height);
    const referenceCtx = reference.getContext('2d');
    referenceCtx.fillStyle = '#fff';
    referenceCtx.fillRect(0, 0, width, height);
    referenceCtx.drawImage(signature.img, 0, 0, width, height);
    const reduce = (source, sx, sy) => {
      const small = canvasOf(rect.width, rect.height);
      const ctx = small.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(source, sx, sy, width, height, 0, 0, rect.width, rect.height);
      const data = ctx.getImageData(0, 0, rect.width, rect.height).data;
      release(small);
      return data;
    };
    const want = reduce(reference, 0, 0);
    const got = reduce(canvas, x, y);
    release(reference);
    let ink = 0;
    let found = 0;
    for (let i = 0; i < want.length; i += 4) {
      const level = luminance(want, i);
      if (level < 160) {
        ink += 1;
        if (got[i + 3] > 0 && luminance(got, i) < level + 60) found += 1;
      }
    }
    return ink > 0 && found / ink > 0.9;
  }

  function thumbnail(canvas) {
    const small = canvasOf(309, 400);
    small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
    const url = small.toDataURL();
    release(small);
    return url;
  }

  /**
   * Rasterise a page, repeating until two passes agree: Safari can leave fonts
   * or images out of the first pass.
   */
  async function rasterise(element, options) {
    let previous = '';
    let canvas = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (canvas) release(canvas);
      canvas = await window.htmlToImage.toCanvas(element, options);
      const current = thumbnail(canvas);
      if (current === previous) break;
      previous = current;
    }
    return canvas;
  }

  async function pageToPng(page, signature) {
    const options = {
      width: PAGE.width,
      height: PAGE.height,
      pixelRatio: EXPORT_SCALE,
      backgroundColor: '#ffffff',
      fontEmbedCSS: await fontEmbedCss(),
      // The signature is painted directly on the canvas below, never through SVG.
      filter: (node) => !node.classList?.contains('pg-signature')
    };

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const canvas = await rasterise(page.element, options);
      if (signature) {
        const rect = page.signatureRect;
        canvas.getContext('2d').drawImage(
          signature.img,
          rect.x * EXPORT_SCALE, rect.y * EXPORT_SCALE, rect.width * EXPORT_SCALE, rect.height * EXPORT_SCALE
        );
        if (!signaturePresent(canvas, signature, rect)) {
          release(canvas);
          continue;
        }
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      release(canvas);
      if (blob) return blob;
    }
    throw new Error(signature ? 'The signature did not appear in the image' : 'The image could not be created');
  }

  window.RxExport = { loadFonts, fontEmbedCss, render, prepareSignature, pageToPng };
})();
