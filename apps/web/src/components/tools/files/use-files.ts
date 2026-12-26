'use client';

import {
  type FileFolderDto,
  type FileItemDto,
  type FileKind,
  type FileListDto,
  type FileSummaryDto,
  type UpdateFileInput,
  type UploadedFileDto,
} from '@jotion/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  File as FileIcon,
  FileText,
  Film,
  ImageIcon,
  Music,
  NotepadText,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { api, apiDelete, apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { pageHref } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { pickPage } from '@/lib/quick-search-store';
import { formatBytes } from '@/lib/upload';

export const KIND_STYLE: Record<FileKind, { icon: LucideIcon; color: string }> = {
  image: { icon: ImageIcon, color: 'blue' },
  video: { icon: Film, color: 'red' },
  audio: { icon: Music, color: 'purple' },
  pdf: { icon: FileText, color: 'orange' },
  document: { icon: NotepadText, color: 'green' },
  other: { icon: FileIcon, color: 'gray' },
};

export interface FileFilter {
  where: 'all' | 'pages' | 'shelf';
  folder: string | null;
  kind: string | null;
  q: string;
  sort: string;
}

export function useFiles(ws: string, filter: FileFilter) {
  const [sort, dir] = filter.sort.split('-') as [string, string];
  const params = new URLSearchParams({ where: filter.where, sort, dir });
  if (filter.folder) params.set('folder', filter.folder);
  if (filter.kind) params.set('kind', filter.kind);
  if (filter.q) params.set('q', filter.q);
  const query = useInfiniteQuery({
    queryKey: [...qk.files(ws), 'list', params.toString()],
    queryFn: ({ pageParam }) =>
      apiGet<FileListDto>(`/workspaces/${ws}/files?${params.toString()}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next,
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
  });
  // Kommt beim Nachladen vorn etwas dazu, rutscht der Rest: doppelte Einträge auslassen
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (query.data?.pages ?? [])
      .flatMap((p) => p.items)
      .filter((f) => !seen.has(f.id) && seen.add(f.id));
  }, [query.data]);
  return { query, items };
}

export const useFileSummary = (ws: string) =>
  useQuery({
    queryKey: [...qk.files(ws), 'summary'],
    queryFn: () => apiGet<FileSummaryDto>(`/workspaces/${ws}/files/summary`),
    refetchOnMount: 'always',
  });

/** Der Name steht mit in der Adresse, damit nach dem Umbenennen nicht der alte aus dem Cache kommt */
export const downloadHref = (f: Pick<FileItemDto, 'url' | 'name'>) =>
  `${f.url}?download=1&name=${encodeURIComponent(f.name ?? '')}`;

/** Download starten, ohne die Seite zu verlassen */
export function startDownload(href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = '';
  document.body.append(a);
  a.click();
  a.remove();
}

export type FileActions = ReturnType<typeof useFileActions>;

/** Alles, was man mit Dateien tun kann; Fehler erscheinen als Hinweis */
export function useFileActions(ws: string) {
  const t = useTranslations('files');
  const locale = useLocale();
  const qc = useQueryClient();
  const router = useRouter();
  const refresh = () => qc.invalidateQueries({ queryKey: qk.files(ws) });

  /** true, wenn es geklappt hat */
  const run = async (action: Promise<unknown>): Promise<boolean> => {
    try {
      await action;
      await refresh();
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    }
  };

  return {
    ws,
    refresh,
    update: (ids: string[], input: UpdateFileInput) =>
      run(Promise.all(ids.map((id) => apiPatch(`/files/${id}`, input)))),
    remove: async (ids: string[]) => {
      const ok = await run(apiPost(`/workspaces/${ws}/files/delete`, { ids }));
      if (ok) toast.success(t('removed', { count: ids.length }));
      return ok;
    },
    createFolder: (name: string) =>
      run(apiPost<FileFolderDto>(`/workspaces/${ws}/file-folders`, { name })),
    renameFolder: (id: string, name: string) => run(apiPatch(`/file-folders/${id}`, { name })),
    deleteFolder: (id: string) => run(apiDelete(`/file-folders/${id}`)),
    openPage: (f: FileItemDto, index = 0) => {
      const page = f.pages[index];
      if (page)
        router.push(
          `${pageHref(ws, page.id)}${page.blockId ? `#${encodeURIComponent(page.blockId)}` : ''}`,
        );
    },
    insert: async (f: FileItemDto) => {
      const pageId = await pickPage('file');
      if (!pageId || !(await run(apiPost(`/files/${f.id}/insert`, { pageId })))) return;
      toast.success(t('inserted'), {
        action: { label: t('goToPage'), onClick: () => router.push(pageHref(ws, pageId)) },
      });
    },
    copyLink: (f: FileItemDto) =>
      void navigator.clipboard?.writeText(`${window.location.origin}${f.url}`).then(
        () => toast.success(t('copied')),
        () => undefined,
      ),
    /** Lädt nacheinander in die Ablage hoch, mit Fortschritt im Hinweis unten */
    upload: async (files: File[], folder: string | null, max?: number) => {
      const list = files.filter((f) => {
        if (!max || f.size <= max) return true;
        toast.error(t('tooLarge', { name: f.name, size: formatBytes(max, locale) }));
        return false;
      });
      if (!list.length) return;
      const id = `upload-${Date.now()}`;
      let count = 0;
      for (const [i, file] of list.entries()) {
        toast.loading(t('uploading', { done: i + 1, total: list.length }), { id });
        const form = new FormData();
        form.append('file', file, file.name);
        try {
          await api<UploadedFileDto>(
            `/workspaces/${ws}/shelf${folder ? `?folder=${folder}` : ''}`,
            { method: 'POST', body: form },
          );
          count++;
        } catch (err) {
          toast.error(t('uploadFailed', { name: file.name, message: errorMessage(err) }));
        }
      }
      toast.dismiss(id);
      if (!count) return;
      toast.success(t('uploaded', { count }));
      await refresh();
    },
  };
}
