'use client';

import type { FeedbackDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bug, CheckCircle2, ExternalLink, Lightbulb, RotateCcw, Trash2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, errorMessage } from '@/lib/api-client';

const btn =
  'inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2 text-[13px] hover:bg-hover disabled:opacity-40';

/**
 * 1.2: Feedback im Admin-Bereich. "Als GitHub-Issue öffnen" öffnet ein vorausgefülltes Issue ohne
 * Name, E-Mail und Seitenpfad; gesendet wird es erst, wenn der Admin es auf GitHub abschickt.
 */
export function AdminFeedback() {
  const t = useTranslations('admin');
  const tf = useTranslations('feedback');
  const f = useFormatter();
  const qc = useQueryClient();
  const router = useRouter();
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const list = useQuery({
    queryKey: ['admin', 'feedback', status],
    queryFn: () => apiGet<FeedbackDto[]>(`/admin/feedback?status=${status}`),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin', 'feedback'] });
    // Zähler in der Seitenleiste
    router.refresh();
  };
  const update = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      apiPatch(`/admin/feedback/${id}`, { done }),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/admin/feedback/${id}`),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <section data-testid="admin-feedback">
      <div className="flex items-center gap-3">
        <h2 className="text-[15px] font-semibold">{t('feedback')}</h2>
        <div className="ml-auto flex rounded-md border border-border p-0.5 text-[13px]">
          {(['open', 'done'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={cn(
                'rounded px-2 py-0.5',
                status === s ? 'bg-active font-medium' : 'text-fg-muted hover:bg-hover',
              )}
              aria-pressed={status === s}
            >
              {t(s === 'open' ? 'feedbackOpen' : 'feedbackDone')}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-[13px] text-fg-muted">{t('feedbackHint')}</p>
      {list.data && list.data.length === 0 && (
        <p className="mt-3 text-[13px] text-fg-subtle">{t('feedbackEmpty')}</p>
      )}
      <ul className="mt-3 divide-y divide-border">
        {list.data?.map((item) => (
          <li key={item.id} className="py-3" data-testid="admin-feedback-item">
            <div className="flex items-center gap-2 text-[12px] text-fg-muted">
              {item.kind === 'PROBLEM' ? (
                <Bug className="size-3.5 text-[var(--c-red)]" />
              ) : (
                <Lightbulb className="size-3.5 text-[var(--c-yellow)]" />
              )}
              <span className="font-medium text-fg">
                {tf(item.kind === 'PROBLEM' ? 'problem' : 'suggestion')}
              </span>
              <span>·</span>
              <span className="truncate">{item.user?.name ?? t('feedbackDeletedUser')}</span>
              <span className="ml-auto shrink-0">
                {f.dateTime(new Date(item.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px]">{item.text}</p>
            <div className="mt-1 text-[12px] text-fg-subtle">
              {[`Jotion ${item.appVersion}`, item.browser, item.path].filter(Boolean).join(' · ')}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                href={item.issueUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={btn}
                data-testid="admin-feedback-issue"
              >
                <ExternalLink className="size-3.5" />
                {t('feedbackIssue')}
              </a>
              <button
                type="button"
                className={btn}
                disabled={update.isPending}
                onClick={() => update.mutate({ id: item.id, done: !item.doneAt })}
                data-testid="admin-feedback-done"
              >
                {item.doneAt ? (
                  <RotateCcw className="size-3.5" />
                ) : (
                  <CheckCircle2 className="size-3.5" />
                )}
                {t(item.doneAt ? 'feedbackReopen' : 'feedbackMarkDone')}
              </button>
              <button
                type="button"
                className={btn}
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(t('feedbackDeleteConfirm'))) remove.mutate(item.id);
                }}
                aria-label={t('feedbackDelete')}
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
