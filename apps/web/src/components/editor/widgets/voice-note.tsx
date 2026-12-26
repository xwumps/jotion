'use client';

import type { Editor, Range } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  CircleAlert,
  Download,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { errorMessage } from '@/lib/api-client';
import { uploadFile } from '@/lib/upload';
import { findUpload } from '../media-paste';

/**
 * Sprachnotiz: Im Dokument steht nur ein leerer Audio-Block mit einer Kennung (uploadId), die
 * Aufnahme läuft in diesem Tab daneben. So übersteht sie, dass die Ansicht des Blocks durch
 * Änderungen anderer neu entsteht, und andere sehen nie eine halbe Aufnahme.
 */
type Problem = 'insecure' | 'unsupported' | 'denied' | 'noDevice' | 'failed';
interface Recording {
  editor: Editor;
  workspaceId: string;
  phase: 'asking' | 'recording' | 'paused' | 'uploading' | 'error';
  problem?: Problem;
  detail?: string;
  recorder?: MediaRecorder;
  stream?: MediaStream;
  audio?: AudioContext;
  analyser?: AnalyserNode;
  /** Aufgenommene Zeit bis zur letzten Pause, dazu der Beginn des laufenden Abschnitts */
  elapsed: number;
  since: number | null;
  file?: File;
  /** Räumt die Lauscher am Editor weg */
  detach: () => void;
}

const recordings = new Map<string, Recording>();
const listeners = new Set<() => void>();
function patch(id: string, next: Partial<Recording>) {
  const r = recordings.get(id);
  if (!r) return;
  recordings.set(id, { ...r, ...next });
  listeners.forEach((l) => l());
}

const warnBeforeLeaving = (e: BeforeUnloadEvent) => e.preventDefault();

/** Mikrofon freigeben (das Aufnahmezeichen im Browser verschwindet) */
function release(r: Recording) {
  r.stream?.getTracks().forEach((t) => t.stop());
  if (r.audio && r.audio.state !== 'closed') void r.audio.close();
}

/** Aufnahme verwerfen; mit removeBlock auch den Platzhalter im Dokument */
function discard(id: string, removeBlock = false) {
  const r = recordings.get(id);
  if (!r) return;
  recordings.delete(id);
  r.detach();
  if (r.recorder && r.recorder.state !== 'inactive') {
    r.recorder.onstop = null;
    r.recorder.stop();
  }
  release(r);
  if (!recordings.size) window.removeEventListener('beforeunload', warnBeforeLeaving);
  listeners.forEach((l) => l());
  if (!removeBlock || r.editor.isDestroyed) return;
  const hit = findUpload(r.editor.state.doc, id);
  if (hit) r.editor.view.dispatch(r.editor.state.tr.delete(hit.pos, hit.pos + hit.node.nodeSize));
}

const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
const EXTENSIONS: Record<string, string> = { webm: 'webm', mp4: 'm4a', ogg: 'ogg' };

async function record(id: string) {
  patch(id, { phase: 'asking', problem: undefined, elapsed: 0, since: null });
  const fail = (problem: Problem) => patch(id, { phase: 'error', problem });
  // Ohne HTTPS (oder localhost) gibt der Browser das Mikrofon nie frei
  if (!window.isSecureContext) return fail('insecure');
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
    return fail('unsupported');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') return fail('denied');
    if (name === 'NotFoundError' || name === 'NotReadableError') return fail('noDevice');
    return fail('unsupported');
  }
  // Während der Frage nach dem Mikrofon abgebrochen
  if (!recordings.has(id)) return stream.getTracks().forEach((t) => t.stop());
  try {
    const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const type = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0]!;
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}-${pad(now.getMinutes())}`;
      const ext = EXTENSIONS[type.split('/')[1] ?? ''] ?? 'webm';
      const r = recordings.get(id);
      if (r) release(r);
      patch(id, { file: new File(chunks, `${stamp}.${ext}`, { type }) });
      void upload(id);
    };
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 512;
    audio.createMediaStreamSource(stream).connect(analyser);
    recorder.start(1000);
    patch(id, { phase: 'recording', stream, recorder, audio, analyser, since: Date.now() });
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    fail('unsupported');
  }
}

async function upload(id: string) {
  const start = recordings.get(id);
  if (!start?.file) return;
  patch(id, { phase: 'uploading', problem: undefined });
  try {
    const res = await uploadFile(start.workspaceId, start.file);
    const { editor, file } = start;
    const hit = editor.isDestroyed ? null : findUpload(editor.state.doc, id);
    if (hit)
      editor.view.dispatch(
        editor.state.tr.setNodeMarkup(hit.pos, undefined, {
          ...hit.node.attrs,
          src: res.url,
          name: res.name ?? file!.name,
          size: res.size,
          mime: file!.type,
          uploadId: null,
        }),
      );
    discard(id);
  } catch (err) {
    // Die Aufnahme bleibt im Speicher: erneut versuchen oder als Datei sichern
    patch(id, { phase: 'error', problem: 'failed', detail: errorMessage(err) });
  }
}

/** Slash-Befehl: Audio-Block einfügen und sofort aufnehmen */
export function startVoiceNote(editor: Editor, range: Range | null, workspaceId: string) {
  const id = crypto.randomUUID();
  const onDestroy = () => discard(id);
  // Block gelöscht: Mikrofon sofort aus
  const onUpdate = () => {
    if (!findUpload(editor.state.doc, id)) discard(id);
  };
  const chain = editor.chain().focus();
  if (range) chain.deleteRange(range);
  recordings.set(id, {
    editor,
    workspaceId,
    phase: 'asking',
    elapsed: 0,
    since: null,
    detach: () => {
      editor.off('destroy', onDestroy);
      editor.off('update', onUpdate);
    },
  });
  if (!chain.insertContent({ type: 'audio', attrs: { uploadId: id } }).run()) {
    recordings.delete(id);
    return;
  }
  editor.on('destroy', onDestroy);
  editor.on('update', onUpdate);
  window.addEventListener('beforeunload', warnBeforeLeaving);
  void record(id);
}

/** Laufende Aufnahme zu einem Audio-Block, sofern sie in diesem Tab läuft */
export const useRecording = (id: unknown): Recording | undefined =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => (typeof id === 'string' ? recordings.get(id) : undefined),
    () => undefined,
  );

const BARS = 48;

/** Lautstärke der letzten Sekunden als Balken */
function Wave({ recording }: { recording: Recording }) {
  const { analyser, phase } = recording;
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: BARS }, () => 0));
  useEffect(() => {
    if (!analyser || phase !== 'recording') return;
    const data = new Uint8Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(data);
      const peak = data.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 128;
      setLevels((l) => [...l.slice(1), Math.min(1, peak * 1.6)]);
    }, 90);
    return () => clearInterval(timer);
  }, [analyser, phase]);
  return (
    <div className="flex h-8 min-w-0 flex-1 items-center justify-end gap-[2px] overflow-hidden">
      {levels.map((v, i) => (
        <span
          key={i}
          className="w-[3px] shrink-0 rounded-full bg-[var(--c-red)] transition-[height] duration-75"
          style={{ height: `${10 + v * 90}%`, opacity: 0.25 + (i / BARS) * 0.75 }}
        />
      ))}
    </div>
  );
}

function Clock({ recording }: { recording: Recording }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (recording.since === null) return;
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, [recording.since]);
  const ms = recording.elapsed + (recording.since === null ? 0 : Date.now() - recording.since);
  const s = Math.floor(ms / 1000);
  return (
    <span className="w-11 shrink-0 text-[14px] font-medium tabular-nums" data-testid="voice-time">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

export function VoiceRecorder({ id, recording: r }: { id: string; recording: Recording }) {
  const t = useTranslations('widgets.voice');
  const download = useRef<HTMLAnchorElement>(null);
  // Sperrt jemand die Seite während der Aufnahme, bleibt nur Verwerfen
  const editable = useEditorState({ editor: r.editor, selector: ({ editor: e }) => e.isEditable });
  const icon = (label: string, Icon: typeof Pause, onClick: () => void, testId: string) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-8 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-active touch:size-10"
      data-testid={testId}
    >
      <Icon className="pointer-events-none size-4" />
    </button>
  );
  const remove = icon(t('discard'), Trash2, () => discard(id, true), 'voice-discard');
  const frame = (children: ReactNode) => (
    <div
      className="flex min-h-14 items-center gap-2 rounded-xl border border-border bg-hover px-3 py-2"
      data-testid="voice-note"
      data-phase={r.phase}
    >
      {children}
    </div>
  );

  if (r.phase === 'error') {
    const failed = r.problem === 'failed';
    const Icon = failed ? CircleAlert : MicOff;
    return frame(
      <>
        <Icon className="size-5 shrink-0 text-[var(--c-red)]" />
        <div className="min-w-0 flex-1 text-[13px]" role="alert" data-testid="voice-problem">
          <div className="font-medium text-fg">{t(`problem.${r.problem!}.title`)}</div>
          <div className="text-fg-muted">
            {t(`problem.${r.problem!}.hint`, { detail: r.detail ?? '' })}
          </div>
        </div>
        {failed &&
          icon(
            t('save'),
            Download,
            () => {
              const url = URL.createObjectURL(r.file!);
              const a = download.current!;
              a.href = url;
              a.download = r.file!.name;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 10_000);
            },
            'voice-save',
          )}
        <a ref={download} className="hidden" aria-hidden />
        {r.problem !== 'insecure' &&
          r.problem !== 'unsupported' &&
          icon(t('retry'), RotateCcw, () => void (failed ? upload(id) : record(id)), 'voice-retry')}
        {remove}
      </>,
    );
  }
  if (r.phase === 'asking' || r.phase === 'uploading')
    return frame(
      <>
        <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-fg-subtle" />
        <span className="flex-1 text-[14px] text-fg-muted">
          {t(r.phase === 'asking' ? 'asking' : 'uploading')}
        </span>
        {r.phase === 'asking' && remove}
      </>,
    );
  const paused = r.phase === 'paused';
  return frame(
    <>
      <span
        className={`size-2.5 shrink-0 rounded-full bg-[var(--c-red)] ${paused ? 'opacity-40' : 'animate-pulse'}`}
      />
      <Clock recording={r} />
      <Wave recording={r} />
      {icon(
        t(paused ? 'resume' : 'pause'),
        paused ? Play : Pause,
        () => {
          if (paused) {
            r.recorder!.resume();
            patch(id, { phase: 'recording', since: Date.now() });
          } else {
            r.recorder!.pause();
            patch(id, {
              phase: 'paused',
              elapsed: r.elapsed + Date.now() - (r.since ?? Date.now()),
              since: null,
            });
          }
        },
        'voice-pause',
      )}
      {remove}
      <button
        type="button"
        disabled={!editable}
        onClick={() => r.recorder!.stop()}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[var(--c-red)] px-3 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-40 touch:h-10"
        data-testid="voice-stop"
      >
        <Square className="pointer-events-none size-3 fill-current" />
        {t('done')}
      </button>
    </>,
  );
}
