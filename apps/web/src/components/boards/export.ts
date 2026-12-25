import { type RefObject } from 'react';

/** Export als SVG oder PNG: das gezeichnete SVG kopieren, Farben und Bilder fest einsetzen. */

const MAX_SIDE = 8000;

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error('read'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Eigenständiges SVG: ohne CSS-Variablen, mit eingebetteten Bildern */
export async function boardSvg(root: RefObject<HTMLElement | null>): Promise<string | null> {
  const source = root.current?.querySelector('svg');
  if (!source) return null;
  const css = getComputedStyle(document.body);
  const svg = source.cloneNode(true) as SVGSVGElement;
  const [x, y, w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number) as [
    number,
    number,
    number,
    number,
  ];
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', String(Math.round(w)));
  svg.setAttribute('height', String(Math.round(h)));
  svg.removeAttribute('class');
  svg.removeAttribute('data-testid');
  svg.style.fontFamily = css.fontFamily;
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  for (const [k, v] of Object.entries({ x, y, width: w, height: h })) bg.setAttribute(k, String(v));
  bg.setAttribute('fill', 'var(--board-bg)');
  svg.prepend(bg);
  await Promise.all(
    [...svg.querySelectorAll('image')].map(async (img) => {
      const data = await toDataUrl(img.getAttribute('href') ?? '');
      if (data) img.setAttribute('href', data);
      else img.remove();
    }),
  );
  return new XMLSerializer()
    .serializeToString(svg)
    .replace(
      /var\((--[\w-]+)\)/g,
      (_, name: string) => css.getPropertyValue(name).trim() || '#000',
    );
}

export async function svgToPng(svg: string): Promise<Blob | null> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(2, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
