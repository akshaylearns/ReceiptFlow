// Lazy-load the OCR engine only when a scan actually needs recognition.
const asset = (path) => new URL(path, import.meta.url).href;
let ready;
async function worker() {
  if (!ready)
    ready = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = asset('tesseract.min.js');
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load the OCR library.'));
      document.head.append(script);
    });
  await ready;
  const engine = await window.Tesseract.createWorker('eng', 1, {
    workerPath: asset('worker.min.js'),
    workerBlobURL: false,
    corePath: asset('tesseract-core-lstm.wasm.js'),
    langPath: asset('.').slice(0, -1),
  });
  await engine.setParameters({ tessedit_pageseg_mode: '6' });
  return engine;
}

export async function recognize(file) {
  const ext = file.name.toLowerCase().split('.').pop();
  const scans = [],
    texts = [],
    scores = [];
  let engine, pdf;
  async function scan(canvas) {
    scans.push(await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.89)));
    engine ||= await worker();
    const { data } = await engine.recognize(canvas);
    texts.push(data.text);
    scores.push(data.confidence);
  }
  function canvasFor(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width);
    canvas.height = Math.ceil(height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, width, height);
    return canvas;
  }
  try {
    if (ext === 'txt') {
      texts.push(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
    } else if (ext === 'pdf') {
      const pdfjs = await import('./pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = asset('pdf.worker.min.mjs');
      pdf = await pdfjs.getDocument({
        data: await file.arrayBuffer(),
        isEvalSupported: false,
        maxImageSize: 20000000,
      }).promise;
      if (pdf.numPages > 5) throw new Error('Choose a PDF with up to five pages.');
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i),
          base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(3, 2100 / Math.max(base.width, base.height)),
        });
        const canvas = canvasFor(viewport.width, viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const content = await page.getTextContent();
        const text = content.items
          .map((s) => (s.str || '') + (s.hasEOL ? '\n' : ' '))
          .join('')
          .trim();
        if (text.length < 24) await scan(canvas);
        else {
          texts.push(text);
          scans.push(await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.89)));
        }
        page.cleanup();
      }
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      const bitmap = await createImageBitmap(file);
      if (
        bitmap.width * bitmap.height > 20000000 ||
        Math.max(bitmap.width, bitmap.height) > 16000
      ) {
        bitmap.close();
        throw new Error('Choose an image up to 20 megapixels and 16,000 pixels per side.');
      }
      const scale = Math.min(1.5, 2200 / Math.max(bitmap.width, bitmap.height));
      const canvas = canvasFor(bitmap.width * scale, bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      await scan(canvas);
    } else throw new Error('Choose a PDF, JPG, PNG, WebP or TXT file.');
    const raw_text = texts.join('\n').trim();
    if (raw_text.length > 60000 || raw_text.includes('\0'))
      throw new Error('Choose a document with up to 60,000 characters and no binary data.');
    return {
      raw_text,
      scans,
      pages: scans.length || 1,
      source:
        ext === 'txt'
          ? 'Text'
          : ext === 'pdf'
            ? scores.length
              ? 'PDF + OCR'
              : 'PDF text'
            : 'Image OCR',
      confidence: scores.length
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : null,
    };
  } finally {
    if (engine) await engine.terminate();
    if (pdf) await pdf.destroy();
  }
}
