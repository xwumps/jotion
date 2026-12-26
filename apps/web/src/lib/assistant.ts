import {
  AI_ERROR_REASONS,
  type AiErrorReason,
  type AiNote,
  type AiStatusDto,
  type AiStreamEvent,
  type AiTargetDto,
  type AiWriteInput,
  type ApiError,
} from '@jotion/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMe } from '@/components/app/providers';
import { apiGet, ApiClientError } from './api-client';
import { qk } from './query-keys';

/** Eingerichtete KI-Anbieter; Gäste haben keine KI */
export function useAiStatus() {
  const me = useMe();
  return useQuery({
    queryKey: qk.aiStatus,
    queryFn: () => apiGet<AiStatusDto>('/assistant/status'),
    enabled: !me.user.isGuest,
    staleTime: 5 * 60_000,
  });
}

/** Wer die Daten bekommt; null, solange keine KI eingerichtet ist: dann zeigt nichts darauf */
export const useAiTarget = (): AiTargetDto | null => useAiStatus().data?.active ?? null;

/** Name fürs Anzeigen: bei der offenen Schnittstelle sagt nur die Adresse, wer es ist */
export const aiTargetName = (t: AiTargetDto): string =>
  t.kind === 'openai' ? t.host : `${t.kind === 'ollama' ? 'Ollama' : 'Anthropic'} (${t.host})`;

/** Antwort als Ereignisse lesen; endet mit "done", "error" oder dem Abbruch */
export async function streamAi(
  path: string,
  body: unknown,
  onEvent: (e: AiStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(`/api/assistant${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = ((await res.json().catch(() => null)) as ApiError | null)?.error;
    throw new ApiClientError(res.status, err?.code ?? 'internal', err?.message ?? '', err?.details);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  let ended = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    rest += value;
    const lines = rest.split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const event = JSON.parse(line.slice(6)) as AiStreamEvent;
      ended ||= event.type === 'done' || event.type === 'error';
      onEvent(event);
    }
  }
  if (!ended) throw new ApiClientError(0, 'internal', '', { reason: 'unreachable' });
}

/** Verständlicher Fehlertext in der Sprache der Oberfläche */
export function useAiError(): (err: unknown) => string {
  const t = useTranslations('assistant.errors');
  return useCallback(
    (err) => {
      const { reason, message } =
        err instanceof ApiClientError
          ? {
              reason: (err.details as { reason?: AiErrorReason } | undefined)?.reason,
              message: err.message,
            }
          : err && typeof err === 'object' && 'reason' in err
            ? (err as { reason: AiErrorReason; message: string })
            : { reason: undefined, message: '' };
      if (reason && reason !== 'other' && AI_ERROR_REASONS.includes(reason)) return t(reason);
      return message || t('other');
    },
    [t],
  );
}

export interface AiWriteState {
  running: boolean;
  text: string;
  note: AiNote | null;
  error: string | null;
}
const IDLE: AiWriteState = { running: false, text: '', note: null, error: null };

/** Schreibhilfe: eine Anfrage zur Zeit, Text kommt nach und nach; schließen bricht ab */
export function useAiWrite() {
  const [state, setState] = useState(IDLE);
  const abort = useRef<AbortController | null>(null);
  const explain = useAiError();
  useEffect(() => () => abort.current?.abort(), []);

  const stop = useCallback(() => {
    abort.current?.abort();
    setState((s) => ({ ...s, running: false }));
  }, []);
  const run = useCallback(
    async (input: AiWriteInput) => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      const set = (patch: (s: AiWriteState) => Partial<AiWriteState>) => {
        if (!ctrl.signal.aborted) setState((s) => ({ ...s, ...patch(s) }));
      };
      setState({ ...IDLE, running: true });
      try {
        await streamAi(
          '/write',
          input,
          (e) => {
            if (e.type === 'text') set((s) => ({ text: s.text + e.delta }));
            else if (e.type === 'note') set(() => ({ note: e.note }));
            else if (e.type === 'error') set(() => ({ error: explain(e) }));
          },
          ctrl.signal,
        );
      } catch (err) {
        set(() => ({ error: explain(err) }));
      }
      set(() => ({ running: false }));
    },
    [explain],
  );
  const reset = useCallback(() => {
    abort.current?.abort();
    setState(IDLE);
  }, []);
  return { ...state, run, stop, reset };
}
