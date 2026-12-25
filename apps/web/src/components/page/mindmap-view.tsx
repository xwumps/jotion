'use client';

import type { PageContentDto, PageDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useQuery } from '@tanstack/react-query';
import {
  Download,
  FoldVertical,
  Maximize,
  Minus,
  Plus,
  Text,
  UnfoldVertical,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiGet, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import {
  FONT,
  layoutMindmap,
  lineHeight,
  toMindmap,
  type MindNode,
  type Placed,
} from '@/lib/mindmap';
import type { DocJson } from '@/lib/slides';
import { useIsNarrow } from '@/lib/touch';
import { useDocumentTitle } from '@/lib/use-document-title';
import { IconButton } from '../ui/icon-button';
import { Spinner } from '../ui/pending';
import { Tooltip } from '../ui/tooltip';

const COLORS = ['blue', 'orange', 'green', 'purple', 'red', 'yellow', 'pink', 'brown'];
const colorOf = (branch: number) =>
  branch < 0 ? 'var(--accent)' : `var(--c-${COLORS[branch % COLORS.length]})`;
const clampZoom = (k: number) => Math.min(3, Math.max(0.15, k));

interface View {
  x: number;
  y: number;
  k: number;
}

/** Seite als Mindmap: verschieben, zoomen, Äste zuklappen, als Bild speichern */
export function MindmapView({ pageId }: { pageId: string }) {
  const t = useTranslations('mindmap');
  const tc = useTranslations('common');
  const router = useRouter();
  const page = useQuery({
    queryKey: ['printPage', pageId],
    queryFn: () => apiGet<PageDto>(`/pages/${pageId}`),
    retry: false,
  });
  const content = useQuery({
    queryKey: ['printContent', pageId],
    queryFn: () => apiGet<PageContentDto>(`/pages/${pageId}/content`),
    retry: false,
  });
  const title = page.data?.title || tc('untitled');
  useDocumentTitle(`${title} | Jotion`);
  const [texts, setTexts] = useState(false);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const root = useMemo(
    () => (content.data ? toMindmap(content.data.doc as DocJson, title, texts) : null),
    [content.data, title, texts],
  );
  const narrow = useIsNarrow();
  const map = useMemo(
    () => (root ? layoutMindmap(root, folded, narrow) : null),
    [root, folded, narrow],
  );

  const [view, setView] = useState<View | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const fit = useCallback(() => {
    const el = svg.current;
    if (!el || !map) return;
    const { width, height } = el.getBoundingClientRect();
    const pad = 32;
    const all = clampZoom(
      Math.min((width - pad * 2) / map.box.w, (height - pad * 2 - 56) / map.box.h, 1.4),
    );
    // Auf dem Handy bleibt der Text lesbar: Anfang der Karte zeigen, der Rest liegt zum Schieben rechts
    const k = narrow ? Math.max(all, 0.75) : all;
    setView({
      k,
      x: k > all ? 16 - map.box.x * k : width / 2 - (map.box.x + map.box.w / 2) * k,
      y: (height + 40) / 2 - (map.box.y + map.box.h / 2) * k,
    });
  }, [map, narrow]);
  // Beim Öffnen einmal einpassen, danach gehört der Ausschnitt der Person
  const fitted = useRef<boolean | null>(null);
  useEffect(() => {
    if (!map || !svg.current || (view && fitted.current === narrow)) return;
    fitted.current = narrow;
    fit();
  }, [map, view, narrow, fit]);

  const zoom = useCallback((factor: number, cx?: number, cy?: number) => {
    const r = svg.current!.getBoundingClientRect();
    const x = cx ?? r.width / 2;
    const y = cy ?? r.height / 2;
    setView((v) => {
      if (!v) return v;
      const k = clampZoom(v.k * factor);
      return { k, x: x - ((x - v.x) * k) / v.k, y: y - ((y - v.y) * k) / v.k };
    });
  }, []);
  const ready = !!map;
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    // React registriert wheel passiv, hier soll die Seite nicht scrollen
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const d = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) < 1)
        zoom(
          Math.exp(-e.deltaY * d * (e.ctrlKey ? 0.01 : 0.0016)),
          e.clientX - r.left,
          e.clientY - r.top,
        );
      else setView((v) => v && { ...v, x: v.x - e.deltaX * d, y: v.y - e.deltaY * d });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ready, zoom]);

  const close = useCallback(() => {
    if (page.data) router.push(pageHref(page.data.workspaceId, pageId));
    else router.back();
  }, [page.data, pageId, router]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const run = { Escape: close, '+': () => zoom(1.25), '-': () => zoom(0.8), '0': fit }[e.key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [close, zoom, fit]);

  /* Ziehen mit einem Finger oder der Maus, mit zwei Fingern zoomen */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  const onMove = (e: React.PointerEvent) => {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (!moved.current && !other && Math.hypot(now.x - last.x, now.y - last.y) < 4) return;
    moved.current = true;
    svg.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, now);
    if (other) {
      const r = svg.current!.getBoundingClientRect();
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(now.x - other.x, now.y - other.y);
      if (before > 0)
        zoom(after / before, (now.x + other.x) / 2 - r.left, (now.y + other.y) / 2 - r.top);
    } else setView((v) => v && { ...v, x: v.x + now.x - last.x, y: v.y + now.y - last.y });
  };
  const onEnd = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    // Der Klick nach dem Ziehen gilt nicht als Antippen
    if (!pointers.current.size) setTimeout(() => (moved.current = false));
  };

  const branches = useMemo(() => {
    const out: string[] = [];
    const walk = (n: MindNode, depth: number) => {
      if (depth && n.children.length) out.push(n.id);
      n.children.forEach((c) => walk(c, depth + 1));
    };
    if (root) walk(root, 0);
    return out;
  }, [root]);
  const toggle = (id: string) =>
    setFolded((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const save = async () => {
    if (!svg.current || !map) return;
    const url = await toPng(svg.current, map.box);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Mindmap'}.png`;
    a.click();
  };

  const failed = page.error ?? content.error;
  const tool = (label: string, icon: ReactNode, run: () => void, id: string, on?: boolean) => (
    <Tooltip label={label}>
      <IconButton
        className={cn('size-9', on && 'bg-active')}
        aria-label={label}
        aria-pressed={on}
        onClick={run}
        data-testid={id}
      >
        {icon}
      </IconButton>
    </Tooltip>
  );

  return (
    <div className="fixed inset-0 bg-bg text-fg" data-testid="mindmap">
      <header className="absolute inset-x-0 top-0 z-10 flex h-14 items-center gap-2 px-3 pt-[env(safe-area-inset-top)]">
        {tool(t('close'), <X />, close, 'mindmap-close')}
        <h1 className="truncate text-[15px] font-semibold">{title}</h1>
      </header>
      {failed ? (
        <p className="flex h-full items-center justify-center px-6 text-[15px] text-fg-muted">
          {errorMessage(failed)}
        </p>
      ) : !map ? (
        <div className="flex h-full items-center justify-center">
          <Spinner className="size-5 text-fg-subtle" />
        </div>
      ) : (
        <>
          <svg
            ref={svg}
            className="jt-mindmap size-full touch-none cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }}
            onPointerMove={onMove}
            onPointerUp={onEnd}
            onPointerCancel={onEnd}
            onPointerLeave={(e) => e.pointerType === 'mouse' && !e.buttons && onEnd(e)}
          >
            {view && (
              <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                {map.nodes.map((n) => n.from && <Edge key={n.node.id} n={n} />)}
                {map.nodes.map((n) => (
                  <Node
                    key={n.node.id}
                    n={n}
                    label={t(n.folded ? 'unfold' : 'fold', { text: n.node.text })}
                    onToggle={() => !moved.current && toggle(n.node.id)}
                    onOpen={() =>
                      !moved.current &&
                      n.node.blockId &&
                      router.push(`${pageHref(page.data!.workspaceId, pageId)}#${n.node.blockId}`)
                    }
                  />
                ))}
              </g>
            )}
          </svg>
          {!root!.children.length && (
            <p
              className="pointer-events-none absolute inset-x-0 bottom-28 px-6 text-center text-[14px] text-fg-muted"
              data-testid="mindmap-empty"
            >
              {t('empty')}
            </p>
          )}
          <div className="absolute inset-x-0 bottom-[calc(16px+env(safe-area-inset-bottom))] flex justify-center">
            <div className="flex items-center gap-0.5 rounded-full border border-border bg-bg-elevated p-1 shadow-popover">
              {tool(t('zoomOut'), <Minus />, () => zoom(0.8), 'mindmap-out')}
              {tool(t('fit'), <Maximize />, fit, 'mindmap-fit')}
              {tool(t('zoomIn'), <Plus />, () => zoom(1.25), 'mindmap-in')}
              <span className="mx-1 h-5 w-px bg-border" />
              {tool(
                t(folded.size ? 'unfoldAll' : 'foldAll'),
                folded.size ? <UnfoldVertical /> : <FoldVertical />,
                () => {
                  setFolded(folded.size ? new Set() : new Set(branches));
                  setView(null);
                },
                'mindmap-fold-all',
              )}
              {tool(
                t('texts'),
                <Text />,
                () => {
                  setTexts(!texts);
                  setView(null);
                },
                'mindmap-texts',
                texts,
              )}
              {tool(t('save'), <Download />, () => void save(), 'mindmap-save')}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Edge({ n }: { n: Placed }) {
  const x = n.side === 1 ? n.x : n.x + n.w;
  const y = n.y + n.h / 2;
  const from = n.from!;
  const mid = (from.x + x) / 2;
  return (
    <path
      d={`M${from.x} ${from.y}C${mid} ${from.y} ${mid} ${y} ${x} ${y}`}
      fill="none"
      stroke={colorOf(n.branch)}
      strokeWidth={n.depth === 1 ? 3 : 1.75}
      strokeLinecap="round"
      opacity={n.depth === 1 ? 0.9 : 0.55}
    />
  );
}

function Node({
  n,
  label,
  onToggle,
  onOpen,
}: {
  n: Placed;
  label: string;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const color = colorOf(n.branch);
  const size = FONT[Math.min(n.depth, 2)]!;
  const line = lineHeight(n.depth);
  const textY = n.y + (n.h - n.lines.length * line) / 2 + line * 0.74;
  const box = n.depth < 2;
  const check = n.node.done !== undefined ? 20 : 0;
  // Blätter schließen an ihre Linie an, alles andere steht mittig in seinem Kasten
  const textX = box ? n.x + check / 2 + n.w / 2 : n.side === 1 ? n.x + check + 6 : n.x + n.w - 6;
  const out = n.side === 1 ? n.x + n.w + 11 : n.x - 11;
  return (
    <g data-testid="mindmap-node" data-text={n.node.text}>
      <g
        onClick={onOpen}
        className={cn(n.node.blockId && 'cursor-pointer', 'transition-opacity hover:opacity-75')}
      >
        <rect
          x={n.x}
          y={n.y}
          width={n.w}
          height={n.h}
          rx={n.depth === 0 ? 18 : 11}
          fill={n.depth === 0 ? color : 'var(--bg-elevated)'}
          stroke={n.depth === 1 ? color : 'none'}
          strokeWidth={2}
          fillOpacity={box ? 1 : 0}
        />
        {check > 0 && (
          <circle
            cx={n.x + (n.depth === 1 ? 16 : 6) + 7}
            cy={n.y + n.h / 2}
            r={6}
            fill={n.node.done ? color : 'none'}
            stroke={color}
            strokeWidth={1.6}
          />
        )}
        <text
          fontSize={size}
          fontWeight={n.depth === 0 ? 700 : n.depth === 1 ? 600 : 400}
          fill={n.depth === 0 ? '#fff' : 'var(--fg)'}
          textAnchor={box ? 'middle' : n.side === 1 ? 'start' : 'end'}
          opacity={n.node.done ? 0.55 : 1}
        >
          {n.lines.map((l, i) => (
            <tspan key={i} x={textX} y={textY + i * line}>
              {l}
            </tspan>
          ))}
        </text>
      </g>
      {n.depth > 0 && n.node.children.length > 0 && (
        <g
          role="button"
          tabIndex={0}
          aria-label={label}
          aria-expanded={!n.folded}
          className="cursor-pointer outline-none focus-visible:opacity-60"
          onClick={onToggle}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onToggle()}
          data-testid="mindmap-toggle"
        >
          {/* Große Fläche zum Antippen */}
          <circle cx={out} cy={n.y + n.h / 2} r={18} fill="transparent" />
          <circle
            cx={out}
            cy={n.y + n.h / 2}
            r={n.folded ? 10 : 5}
            fill={n.folded ? color : 'var(--bg)'}
            stroke={color}
            strokeWidth={1.75}
          />
          {n.folded && (
            <text
              x={out}
              y={n.y + n.h / 2 + 3.8}
              fontSize={11}
              fontWeight={600}
              fill="#fff"
              textAnchor="middle"
            >
              {n.node.children.length}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

/** Ganze Mindmap als PNG, mit Hintergrund und den gerade geltenden Farben */
async function toPng(svg: SVGSVGElement, box: { x: number; y: number; w: number; h: number }) {
  const pad = 48;
  const w = box.w + pad * 2;
  const h = box.h + pad * 2;
  const css = getComputedStyle(document.documentElement);
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute('class');
  copy.setAttribute('viewBox', `${box.x - pad} ${box.y - pad} ${w} ${h}`);
  // Browser zeichnen sehr große Flächen nicht mehr
  const scale = Math.min(2, 12_000 / Math.max(w, h));
  copy.setAttribute('width', String(w * scale));
  copy.setAttribute('height', String(h * scale));
  copy.setAttribute('font-family', getComputedStyle(svg).fontFamily);
  copy.querySelector('g')?.removeAttribute('transform');
  // Variablen gelten in einem einzelnen Bild nicht
  const text = new XMLSerializer()
    .serializeToString(copy)
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => css.getPropertyValue(name).trim());
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = css.getPropertyValue('--bg').trim();
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/png');
}
