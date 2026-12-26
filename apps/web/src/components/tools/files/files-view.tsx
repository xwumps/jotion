'use client';

import {
  FILE_FOLDER_NAME_MAX,
  FILES_SELECT_MAX,
  type FileFolderDto,
  type FileItemDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Camera,
  Check,
  Folder,
  FolderInput,
  FolderPlus,
  Lock,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
  FileArchive,
} from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api-client';
import { useIsTouch, useLongPress } from '@/lib/touch';
import { formatBytes } from '@/lib/upload';
import { useLoadMore } from '@/lib/use-load-more';
import { PageIcon } from '../../page/page-icon';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../ui/menu';
import { Select } from '../../ui/select';
import { AppIcon } from '../app-icon';
import { Segmented } from '../charts/segmented';
import { primary, secondary } from '../grades/use-grades';
import { ToolPage } from '../tool-page';
import {
  ConfirmDialog,
  FileMenu,
  FileThumb,
  FolderItems,
  NameDialog,
  type FileMenuProps,
} from './file-bits';
import { FileViewer } from './file-viewer';
import { StorageCard } from './storage-card';
import {
  startDownload,
  useFileActions,
  useFiles,
  useFileSummary,
  type FileActions,
  type FileFilter,
} from './use-files';

const VIEWS = ['grid', 'photos', 'list'] as const;
type View = (typeof VIEWS)[number];
const SORTS = ['date-desc', 'date-asc', 'name-asc', 'name-desc', 'size-desc', 'size-asc'] as const;
const VIEW_KEY = 'jotion:files-view';

type DialogState =
  | { type: 'rename'; file: FileItemDto }
  | { type: 'remove'; ids: string[] }
  | { type: 'new-folder' }
  | { type: 'rename-folder' | 'delete-folder'; folder: FileFolderDto };

/** App "Dateien": alles Hochgeladene auf sichtbaren Seiten und die eigene private Ablage */
export function FilesView({ ws }: { ws: string }) {
  const t = useTranslations('files');
  const touch = useIsTouch();
  const actions = useFileActions(ws);
  const [filter, setFilter] = useState<FileFilter>({
    where: 'all',
    folder: null,
    kind: null,
    q: '',
    sort: 'date-desc',
  });
  const set = (part: Partial<FileFilter>) => setFilter((f) => ({ ...f, ...part }));
  const [search, setSearch] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setFilter((f) => ({ ...f, q: search.trim() })), 200);
    return () => clearTimeout(id);
  }, [search]);
  const [view, setView] = useState<View>('grid');
  useEffect(() => {
    const saved = window.localStorage.getItem(VIEW_KEY) as View | null;
    if (saved && VIEWS.includes(saved)) setView(saved);
  }, []);
  const photos = view === 'photos';

  const { query, items } = useFiles(
    ws,
    photos ? { ...filter, kind: 'image,video', sort: 'date-desc' } : filter,
  );
  const summary = useFileSummary(ws).data;
  const more = useLoadMore(query);
  const folders = summary?.folders ?? [];
  const folder = folders.find((f) => f.id === filter.folder);

  const [selected, setSelected] = useState<Map<string, FileItemDto>>(new Map());
  const anchor = useRef<string | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [single, setSingle] = useState<FileItemDto | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const openIndex = items.findIndex((f) => f.id === openId);
  const selecting = selected.size > 0;
  const { hasNextPage, isFetching, fetchNextPage } = query;

  // Im Betrachter kurz vor dem Ende nachladen
  useEffect(() => {
    if (openIndex >= items.length - 4 && openIndex >= 0 && hasNextPage && !isFetching)
      void fetchNextPage();
  }, [openIndex, items.length, hasNextPage, isFetching, fetchNextPage]);

  /** Auswahl umschalten; mit Umschalttaste alles dazwischen */
  const toggle = (file: FileItemDto, range = false) => {
    const next = new Map(selected);
    const from = items.findIndex((f) => f.id === anchor.current);
    const to = items.findIndex((f) => f.id === file.id);
    if (range && from >= 0 && to >= 0)
      for (const f of items.slice(Math.min(from, to), Math.max(from, to) + 1)) next.set(f.id, f);
    else if (!next.delete(file.id)) next.set(file.id, file);
    if (next.size > FILES_SELECT_MAX) {
      toast.error(t('selectLimit', { count: FILES_SELECT_MAX }));
      return;
    }
    anchor.current = file.id;
    setSelected(next);
  };
  const clear = () => setSelected(new Map());
  useEffect(() => {
    if (!selecting || dialog || openId) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === 'Escape' && !e.defaultPrevented && setSelected(new Map());
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selecting, dialog, openId]);

  const upload = (files: File[]) => {
    if (!files.length) return;
    // Was man hochlädt, soll man danach auch sehen
    if (filter.where === 'pages') set({ where: 'shelf', folder: null });
    void actions.upload(files, folder?.id ?? null, summary?.maxUpload);
  };
  const drop = useFileDrop(upload);

  const itemProps = (file: FileItemDto): ItemProps => ({
    file,
    folders,
    actions,
    selecting,
    selected: selected.has(file.id),
    onToggle: (range) => toggle(file, range),
    onOpen: () => setOpenId(file.id),
    onSelect: () => toggle(file),
    onRename: () => setDialog({ type: 'rename', file }),
    onRemove: () => setDialog({ type: 'remove', ids: [file.id] }),
  });

  const empty = summary?.count === 0 && !folders.length;
  const filtered = filter.q || filter.kind;
  const viewer = single ? [single] : items;
  const viewerIndex = single ? 0 : openIndex;

  return (
    <ToolPage
      ws={ws}
      id="files"
      wide
      actions={
        <>
          {touch && <UploadButton camera onFiles={upload} />}
          <UploadButton compact onFiles={upload} />
        </>
      }
    >
      <div
        className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-28 pt-4 sm:px-14"
        {...drop.props}
        data-testid="files-drop"
      >
        {empty ? (
          <Empty onFiles={upload} />
        ) : (
          <>
            {summary ? (
              <StorageCard
                data={summary}
                kind={photos ? null : filter.kind}
                onKind={(kind) => {
                  set({ kind });
                  if (photos) setView('grid');
                }}
                onOpen={setSingle}
              />
            ) : (
              <div className="mb-6 h-[190px] animate-pulse rounded-2xl bg-hover" />
            )}

            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div className="max-sm:w-full">
                <Segmented
                  value={filter.where}
                  options={[
                    { value: 'all', label: t('all') },
                    { value: 'pages', label: t('onPages') },
                    { value: 'shelf', label: t('shelf') },
                  ]}
                  onChange={(where) => {
                    set({ where, folder: null });
                    clear();
                  }}
                  label={t('where')}
                  testId="files-where"
                />
              </div>
              <label className="flex h-8 min-w-[150px] flex-1 items-center gap-2 rounded-lg border border-border px-2.5 text-[14px] focus-within:border-accent touch:h-10 sm:max-w-[280px]">
                <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('search')}
                  aria-label={t('search')}
                  className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
                  data-testid="files-search"
                />
              </label>
              <div className="ml-auto flex items-center gap-2 max-sm:w-full max-sm:justify-between">
                {!photos && (
                  <Select
                    value={filter.sort}
                    onChange={(e) => set({ sort: e.target.value })}
                    className={cn(inputClass, '!h-8 !w-auto touch:!h-10')}
                    aria-label={t('sort')}
                    data-testid="files-sort"
                  >
                    {SORTS.map((s) => (
                      <option key={s} value={s}>
                        {t(`sorts.${s}`)}
                      </option>
                    ))}
                  </Select>
                )}
                <Segmented
                  value={view}
                  options={VIEWS.map((v) => ({ value: v, label: t(v) }))}
                  onChange={(v) => {
                    setView(v);
                    window.localStorage.setItem(VIEW_KEY, v);
                  }}
                  label={t('view')}
                  testId="files-view"
                />
              </div>
            </div>

            {filter.where === 'shelf' && (
              <Folders
                folders={folders}
                active={filter.folder}
                onPick={(id) => {
                  set({ folder: id });
                  clear();
                }}
                onDialog={setDialog}
              />
            )}

            <div
              className={cn('transition-opacity', query.isPlaceholderData && 'opacity-60')}
              aria-busy={query.isPlaceholderData}
            >
              {query.isPending && <Skeleton />}
              {query.isError && !items.length && (
                <div className="py-14 text-center text-[14px] text-fg-muted">
                  <p title={errorMessage(query.error)}>{t('failed')}</p>
                  <button
                    type="button"
                    className={cn(secondary, 'mt-3')}
                    onClick={() => void query.refetch()}
                  >
                    {t('retry')}
                  </button>
                </div>
              )}
              {query.isSuccess && !items.length && (
                <p
                  className="mx-auto max-w-[420px] py-14 text-center text-[14px] text-fg-subtle"
                  data-testid="files-none"
                >
                  {t(filter.where === 'shelf' && !filtered ? 'emptyShelf' : 'noMatch')}
                </p>
              )}
              {view === 'grid' && items.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {items.map((f) => (
                    <Tile key={f.id} {...itemProps(f)} />
                  ))}
                </ul>
              )}
              {photos && <Photos items={items} itemProps={itemProps} />}
              {view === 'list' && items.length > 0 && (
                <ul data-testid="files-list">
                  <ListHead />
                  {items.map((f) => (
                    <ListRow key={f.id} {...itemProps(f)} />
                  ))}
                </ul>
              )}
              <div ref={more} className="h-px" />
            </div>
          </>
        )}
      </div>

      {drop.over && <DropOverlay size={summary?.maxUpload} folder={folder?.name} />}
      {selecting && (
        <SelectionBar
          files={[...selected.values()]}
          folders={folders}
          actions={actions}
          onClear={clear}
          onRemove={() => setDialog({ type: 'remove', ids: [...selected.keys()] })}
        />
      )}
      {viewer[viewerIndex] && (
        <FileViewer
          items={viewer}
          index={viewerIndex}
          total={single ? null : hasNextPage ? null : items.length}
          actions={actions}
          onIndex={(i) => setOpenId(items[i]!.id)}
          onClose={() => {
            setOpenId(null);
            setSingle(null);
          }}
        />
      )}
      {dialog?.type === 'rename' && (
        <NameDialog
          title={t('rename')}
          label={t('fileName')}
          initial={dialog.file.name ?? ''}
          submit={t('save')}
          onSubmit={(name) => actions.update([dialog.file.id], { name })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'remove' && (
        <ConfirmDialog
          title={t('removeTitle', { count: dialog.ids.length })}
          hint={t('removeHint')}
          onConfirm={async () => {
            const ok = await actions.remove(dialog.ids);
            if (ok) clear();
            return ok;
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {(dialog?.type === 'new-folder' || dialog?.type === 'rename-folder') && (
        <NameDialog
          title={t(dialog.type === 'new-folder' ? 'newFolder' : 'renameFolder')}
          label={t('folderName')}
          initial={dialog.type === 'rename-folder' ? dialog.folder.name : ''}
          submit={t(dialog.type === 'new-folder' ? 'create' : 'save')}
          max={FILE_FOLDER_NAME_MAX}
          onSubmit={(name) =>
            dialog.type === 'new-folder'
              ? actions.createFolder(name)
              : actions.renameFolder(dialog.folder.id, name)
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'delete-folder' && (
        <ConfirmDialog
          title={t('deleteFolder')}
          hint={t('deleteFolderHint')}
          onConfirm={async () => {
            const ok = await actions.deleteFolder(dialog.folder.id);
            if (ok) set({ folder: null });
            return ok;
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </ToolPage>
  );
}

// ------------------------------------------------------------------ Hochladen

/** Dateien von außen auf die App ziehen; Ordner lassen sich so nicht hochladen */
function useFileDrop(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const external = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  return {
    over,
    props: {
      onDragEnter: (e: DragEvent) => {
        if (!external(e)) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      },
      onDragOver: (e: DragEvent) => external(e) && e.preventDefault(),
      onDragLeave: (e: DragEvent) => {
        if (external(e) && --depth.current <= 0) {
          depth.current = 0;
          setOver(false);
        }
      },
      onDrop: (e: DragEvent) => {
        if (!external(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const isFolder = [...e.dataTransfer.items].map(
          (i) => i.webkitGetAsEntry?.()?.isDirectory ?? false,
        );
        onFiles([...e.dataTransfer.files].filter((_, i) => !isFolder[i]));
      },
    },
  };
}

function DropOverlay({ size, folder }: { size?: number; folder?: string }) {
  const t = useTranslations('files');
  const locale = useLocale();
  return (
    <div
      className="pointer-events-none fixed inset-3 z-30 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[var(--c-brown)] bg-bg/90 text-center backdrop-blur-sm"
      data-testid="files-drop-overlay"
    >
      <AppIcon id="files" size={64} />
      <p className="text-[20px] font-semibold">{folder ?? t('drop')}</p>
      {size && (
        <p className="text-[14px] text-fg-muted">
          {t('dropHint', { size: formatBytes(size, locale) })}
        </p>
      )}
    </div>
  );
}

function UploadButton({
  camera = false,
  compact = false,
  onFiles,
}: {
  camera?: boolean;
  /** Am Handy nur das Symbol (Kopfzeile) */
  compact?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const t = useTranslations('files');
  const input = useRef<HTMLInputElement>(null);
  const label = t(camera ? 'camera' : 'upload');
  const testId = camera ? 'files-camera' : 'files-upload';
  return (
    <>
      {camera ? (
        <IconButton
          className="size-10"
          aria-label={label}
          onClick={() => input.current?.click()}
          data-testid={testId}
        >
          <Camera />
        </IconButton>
      ) : (
        <button
          type="button"
          className={primary}
          onClick={() => input.current?.click()}
          data-testid={testId}
        >
          <Upload />
          <span className={cn(compact && 'max-sm:sr-only')}>{label}</span>
        </button>
      )}
      <input
        ref={input}
        type="file"
        className="hidden"
        {...(camera ? { accept: 'image/*', capture: 'environment' as const } : { multiple: true })}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
        data-testid={`${testId}-input`}
      />
    </>
  );
}

function Empty({ onFiles }: { onFiles: (files: File[]) => void }) {
  const t = useTranslations('files');
  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center rounded-3xl border-2 border-dashed border-border px-6 text-center"
      data-testid="files-empty"
    >
      <AppIcon id="files" size={72} />
      <h2 className="mt-6 text-[24px] font-semibold tracking-tight">{t('emptyTitle')}</h2>
      <p className="mb-6 mt-2 max-w-[460px] text-[15px] leading-relaxed text-fg-muted">
        {t('empty')}
      </p>
      <UploadButton onFiles={onFiles} />
    </div>
  );
}

// ------------------------------------------------------------------ Ordner

function Folders({
  folders,
  active,
  onPick,
  onDialog,
}: {
  folders: FileFolderDto[];
  active: string | null;
  onPick: (id: string | null) => void;
  onDialog: (d: DialogState) => void;
}) {
  const t = useTranslations('files');
  const chip = (on: boolean) =>
    cn(
      'flex h-9 items-center gap-2 rounded-lg border px-3 text-[14px] transition-colors touch:h-10',
      on ? 'border-fg/30 bg-active font-medium' : 'border-border hover:bg-hover',
    );
  const current = folders.find((f) => f.id === active);
  return (
    <div className="mb-5">
      <p className="mb-2 flex items-center gap-1.5 text-[13px] text-fg-subtle">
        <Lock className="size-3.5" aria-hidden />
        {t('shelfHint')}
      </p>
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label={t('folders')}
        data-testid="files-folders"
      >
        {folders.length > 0 && (
          <>
            <button
              type="button"
              aria-pressed={!active}
              className={chip(!active)}
              onClick={() => onPick(null)}
            >
              {t('allFolders')}
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={active === f.id}
                className={chip(active === f.id)}
                onClick={() => onPick(f.id)}
                data-testid="files-folder"
                data-name={f.name}
              >
                <Folder className="size-4 fill-[var(--cb-brown)] text-[var(--c-brown)]" />
                <span className="max-w-[180px] truncate">{f.name}</span>
                <span className="tabular-nums text-fg-subtle">{f.count}</span>
              </button>
            ))}
            <button
              type="button"
              aria-pressed={active === 'none'}
              className={chip(active === 'none')}
              onClick={() => onPick('none')}
            >
              {t('noFolder')}
            </button>
          </>
        )}
        <button
          type="button"
          className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[14px] text-fg-muted hover:bg-hover touch:h-10"
          onClick={() => onDialog({ type: 'new-folder' })}
          data-testid="files-new-folder"
        >
          <FolderPlus className="size-4" />
          {t('newFolder')}
        </button>
        {current && (
          <Menu>
            <MenuTrigger asChild>
              <IconButton
                className="size-8"
                aria-label={t('folderMenu', { name: current.name })}
                data-testid="files-folder-menu"
              >
                <MoreHorizontal />
              </IconButton>
            </MenuTrigger>
            <MenuContent>
              <MenuItem
                icon={Pencil}
                onSelect={() => onDialog({ type: 'rename-folder', folder: current })}
              >
                {t('renameFolder')}
              </MenuItem>
              <MenuItem
                icon={Trash2}
                destructive
                onSelect={() => onDialog({ type: 'delete-folder', folder: current })}
                data-testid="files-folder-delete"
              >
                {t('deleteFolder')}
              </MenuItem>
            </MenuContent>
          </Menu>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Einträge

interface ItemProps extends FileMenuProps {
  selecting: boolean;
  selected: boolean;
  onToggle: (range: boolean) => void;
}

/** Klick öffnet, beim Auswählen schaltet er um; langes Drücken beginnt eine Auswahl */
function useItemPress({ selecting, onToggle, onOpen }: ItemProps) {
  const press = useLongPress(() => onToggle(false));
  return {
    ...press,
    onClick: (e: MouseEvent) =>
      selecting || e.shiftKey || e.metaKey || e.ctrlKey ? onToggle(e.shiftKey) : onOpen(),
  };
}

function SelectBox({ file, selected, selecting, onToggle, className }: ItemProps) {
  const t = useTranslations('files');
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-label={t('selectFile', { name: file.name ?? t('unnamed') })}
      onClick={(e) => onToggle(e.shiftKey)}
      className={cn(
        'flex size-6 items-center justify-center rounded-full border-2 transition-opacity touch:size-7',
        selected
          ? 'border-accent bg-accent text-white'
          : 'border-border bg-bg-elevated/90 text-transparent hover:border-accent',
        !selecting &&
          'opacity-0 focus-visible:opacity-100 group-hover:opacity-100 touch:pointer-events-none',
        className,
      )}
      data-testid="file-check"
    >
      <Check className="size-3.5" strokeWidth={3} />
    </button>
  );
}

const itemData = (p: ItemProps) => ({
  'data-testid': 'file-item',
  'data-name': p.file.name ?? '',
  'data-selected': p.selected || undefined,
});

function Tile(props: ItemProps) {
  const t = useTranslations('files');
  const locale = useLocale();
  const { file, selected } = props;
  const press = useItemPress(props);
  const page = file.pages[0];
  return (
    <li className="group relative min-w-0" {...itemData(props)}>
      <button
        type="button"
        className="block w-full select-none rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-accent [-webkit-touch-callout:none]"
        {...press}
        data-testid="file-open"
      >
        <FileThumb
          file={file}
          iconSize={40}
          className={cn(
            'aspect-[4/3] w-full rounded-2xl ring-1 ring-inset ring-border transition-[transform,box-shadow] duration-200 motion-reduce:transform-none',
            selected
              ? 'scale-[0.95] outline-[3px] outline-offset-2 outline-accent'
              : 'group-hover:-translate-y-0.5 group-hover:shadow-[0_10px_24px_-14px_rgba(15,15,15,0.45)]',
          )}
        />
        <span className="mt-2 block truncate pr-8 text-[14px] font-medium">
          {file.name ?? t('unnamed')}
        </span>
        <span className="flex items-center gap-1 pr-8 text-[12px] text-fg-subtle">
          {page ? (
            <span className="truncate">{page.title || t('untitled')}</span>
          ) : (
            <>
              <Lock className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{t('shelf')}</span>
            </>
          )}
          <span className="shrink-0">· {formatBytes(file.size, locale)}</span>
        </span>
      </button>
      <SelectBox {...props} className="absolute left-2.5 top-2.5" />
      <FileMenu {...props} className="absolute -right-1 bottom-1.5 touch:size-9" />
    </li>
  );
}

function Photos({
  items,
  itemProps,
}: {
  items: FileItemDto[];
  itemProps: (f: FileItemDto) => ItemProps;
}) {
  const format = useFormatter();
  const months = useMemo(() => {
    const out: { key: string; date: Date; items: FileItemDto[] }[] = [];
    for (const f of items) {
      const date = new Date(f.createdAt);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      if (out.at(-1)?.key !== key) out.push({ key, date, items: [] });
      out.at(-1)!.items.push(f);
    }
    return out;
  }, [items]);
  return (
    <div className="space-y-7" data-testid="files-photos">
      {months.map((m) => (
        <section key={m.key} data-testid="files-month">
          <h2 className="sticky top-0 z-10 bg-bg/90 py-2 text-[16px] font-semibold tracking-tight backdrop-blur">
            {format.dateTime(m.date, { month: 'long', year: 'numeric' })}
          </h2>
          <ul className="grid grid-cols-3 gap-1 sm:grid-cols-4 lg:grid-cols-6">
            {m.items.map((f) => (
              <Photo key={f.id} {...itemProps(f)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Photo(props: ItemProps) {
  const t = useTranslations('files');
  const press = useItemPress(props);
  return (
    <li className="group relative" {...itemData(props)}>
      <button
        type="button"
        className="block w-full select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent [-webkit-touch-callout:none]"
        aria-label={props.file.name ?? t('unnamed')}
        {...press}
        data-testid="file-open"
      >
        <FileThumb
          file={props.file}
          className={cn(
            'aspect-square w-full rounded-lg transition-transform duration-200',
            props.selected && 'scale-[0.88] outline-[3px] outline-offset-2 outline-accent',
          )}
        />
      </button>
      <SelectBox {...props} className="absolute left-2 top-2" />
    </li>
  );
}

const COLUMNS =
  'grid grid-cols-[1fr_auto] items-center gap-3 md:grid-cols-[minmax(0,1fr)_100px_minmax(0,180px)_80px_110px_28px]';

function ListHead() {
  const t = useTranslations('files');
  return (
    <li
      className={cn(
        COLUMNS,
        'border-b border-border px-2 pb-2 text-[12px] text-fg-subtle max-md:hidden',
      )}
      aria-hidden
    >
      <span className="pl-[80px]">{t('columns.name')}</span>
      <span>{t('columns.kind')}</span>
      <span>{t('columns.page')}</span>
      <span className="text-right">{t('columns.size')}</span>
      <span>{t('columns.date')}</span>
      <span />
    </li>
  );
}

function ListRow(props: ItemProps) {
  const t = useTranslations('files');
  const locale = useLocale();
  const format = useFormatter();
  const { file, selected, actions } = props;
  const press = useItemPress(props);
  const page = file.pages[0];
  const date = format.dateTime(new Date(file.createdAt), { dateStyle: 'medium' });
  const cell = 'truncate text-[13px] text-fg-muted max-md:hidden';
  return (
    <li
      className={cn(
        COLUMNS,
        'group min-h-12 border-b border-border px-2 transition-colors hover:bg-hover',
        selected && 'bg-active',
      )}
      {...itemData(props)}
    >
      <span className="flex min-w-0 items-center gap-2">
        <SelectBox {...props} className={cn('shrink-0', !props.selecting && 'max-md:hidden')} />
        <button
          type="button"
          className="flex min-w-0 flex-1 select-none items-center gap-3 py-1.5 text-left outline-none focus-visible:underline"
          {...press}
          data-testid="file-open"
        >
          <FileThumb file={file} iconSize={18} className="size-9 shrink-0 rounded-lg" />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-medium">
              {file.name ?? t('unnamed')}
            </span>
            <span className="block truncate text-[12px] text-fg-subtle md:hidden">
              {formatBytes(file.size, locale)} · {page ? page.title || t('untitled') : t('shelf')} ·{' '}
              {date}
            </span>
          </span>
        </button>
      </span>
      <span className={cell}>{t(`kindOne.${file.kind}`)}</span>
      {page ? (
        <button
          type="button"
          onClick={() => actions.openPage(file)}
          className={cn(cell, 'flex items-center gap-1.5 text-left hover:text-fg hover:underline')}
          title={
            file.pages.length > 1 ? t('morePages', { count: file.pages.length - 1 }) : undefined
          }
          data-testid="file-page"
        >
          <PageIcon icon={page.icon} size={16} />
          <span className="truncate">{page.title || t('untitled')}</span>
          {file.pages.length > 1 && (
            <span className="shrink-0 text-fg-subtle">+{file.pages.length - 1}</span>
          )}
        </button>
      ) : (
        <span className={cn(cell, 'flex items-center gap-1.5')}>
          <Lock className="size-3.5 shrink-0" aria-hidden />
          {t('shelf')}
        </span>
      )}
      <span className={cn(cell, 'text-right tabular-nums')}>{formatBytes(file.size, locale)}</span>
      <span className={cell}>{date}</span>
      <FileMenu {...props} className="touch:size-9" />
    </li>
  );
}

function Skeleton() {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-hover" />
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ Auswahl

function SelectionBar({
  files,
  folders,
  actions,
  onClear,
  onRemove,
}: {
  files: FileItemDto[];
  folders: FileFolderDto[];
  actions: FileActions;
  onClear: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('files');
  const locale = useLocale();
  // Ordnen und Löschen geht nur in der eigenen Ablage
  const own = files.every((f) => f.shelf);
  const ids = files.map((f) => f.id);
  return (
    <div
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-2xl border border-border bg-bg-elevated p-1.5 shadow-popover"
      role="toolbar"
      aria-label={t('selected', { count: files.length })}
      data-testid="files-selection"
    >
      <IconButton className="size-8" aria-label={t('clear')} onClick={onClear}>
        <X />
      </IconButton>
      <span className="pr-2 text-[14px] font-medium tabular-nums">
        {t('selected', { count: files.length })}
        <span className="ml-1.5 font-normal text-fg-subtle max-sm:hidden">
          {formatBytes(
            files.reduce((n, f) => n + f.size, 0),
            locale,
          )}
        </span>
      </span>
      <BarButton
        label={t('zip')}
        icon={<FileArchive />}
        onClick={() =>
          startDownload(`/api/workspaces/${actions.ws}/files/zip?ids=${ids.join(',')}`)
        }
        testId="files-zip"
      />
      {own && folders.length > 0 && (
        <Menu>
          <MenuTrigger asChild>
            <button type="button" className={barButton} aria-label={t('moveTo')}>
              <FolderInput />
              <span className="max-sm:hidden">{t('moveTo')}</span>
            </button>
          </MenuTrigger>
          <MenuContent align="center">
            <FolderItems
              folders={folders}
              onPick={(folderId) =>
                void actions.update(ids, { folderId }).then((ok) => ok && onClear())
              }
            />
          </MenuContent>
        </Menu>
      )}
      {own && (
        <BarButton
          label={t('delete')}
          icon={<Trash2 />}
          onClick={onRemove}
          testId="files-remove-selected"
          className="text-[var(--c-red)]"
        />
      )}
    </div>
  );
}

const barButton =
  'flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-[14px] hover:bg-hover touch:h-10 [&_svg]:size-4';

function BarButton({
  label,
  icon,
  onClick,
  testId,
  className,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  testId: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(barButton, className)}
      data-testid={testId}
    >
      {icon}
      <span className="max-sm:hidden">{label}</span>
    </button>
  );
}
