'use client';

import { FILE_NAME_MAX, type FileFolderDto, type FileItemDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  CheckSquare,
  Download,
  Eye,
  FileInput,
  FileSymlink,
  FolderInput,
  Link2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Dialog, DialogContent } from '../../ui/dialog';
import { inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from '../../ui/menu';
import { primary, secondary } from '../grades/use-grades';
import { downloadHref, KIND_STYLE, startDownload, type FileActions } from './use-files';

/** Vorschau: Bild verkleinert, Video als Standbild, sonst das Symbol der Art auf ihrer Farbe */
export function FileThumb({
  file,
  iconSize = 32,
  className,
}: {
  file: FileItemDto;
  iconSize?: number;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const { icon: Icon, color } = KIND_STYLE[file.kind];
  const media = 'size-full object-cover';
  return (
    <span
      className={cn('flex items-center justify-center overflow-hidden', className)}
      style={{ background: `var(--cb-${color})`, color: `var(--c-${color})` }}
    >
      {file.kind === 'image' && !broken ? (
        // eigene Datei, schon verkleinert
        <img
          src={`${file.url}?thumb=1`}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setBroken(true)}
          className={media}
        />
      ) : file.kind === 'video' && !broken && iconSize >= 24 ? (
        <span className="relative size-full">
          <video
            src={`${file.url}#t=0.1`}
            preload="metadata"
            muted
            playsInline
            tabIndex={-1}
            onError={() => setBroken(true)}
            className={media}
          />
          <span className="absolute bottom-2 left-2 rounded-full bg-black/55 p-1.5 text-white">
            <Icon className="size-3.5" />
          </span>
        </span>
      ) : (
        <Icon style={{ width: iconSize, height: iconSize }} strokeWidth={1.6} aria-hidden />
      )}
    </span>
  );
}

export interface FileMenuProps {
  file: FileItemDto;
  folders: FileFolderDto[];
  actions: FileActions;
  onOpen: () => void;
  onSelect: () => void;
  onRename: () => void;
  onRemove: () => void;
  className?: string;
}

export function FileMenu({
  file,
  folders,
  actions,
  onOpen,
  onSelect,
  onRename,
  onRemove,
  className,
}: FileMenuProps) {
  const t = useTranslations('files');
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton
          className={cn('size-7', className)}
          aria-label={t('menu', { name: file.name ?? t('unnamed') })}
          data-testid="file-menu"
        >
          <MoreHorizontal />
        </IconButton>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem icon={Eye} onSelect={onOpen}>
          {t('open')}
        </MenuItem>
        <MenuItem icon={CheckSquare} onSelect={onSelect} data-testid="file-select">
          {t('select')}
        </MenuItem>
        <MenuItem icon={Download} onSelect={() => startDownload(downloadHref(file))}>
          {t('download')}
        </MenuItem>
        {file.pages.length > 0 && (
          <MenuItem
            icon={FileSymlink}
            onSelect={() => actions.openPage(file)}
            data-testid="file-go-to-page"
          >
            {t('goToPage')}
          </MenuItem>
        )}
        <MenuItem
          icon={FileInput}
          onSelect={() => void actions.insert(file)}
          data-testid="file-insert"
        >
          {t('insert')}
        </MenuItem>
        <MenuItem icon={Link2} onSelect={() => actions.copyLink(file)}>
          {t('copyLink')}
        </MenuItem>
        {file.shelf && (
          <>
            <MenuSeparator />
            <MenuItem icon={Pencil} onSelect={onRename} data-testid="file-rename">
              {t('rename')}
            </MenuItem>
            {folders.length > 0 && (
              <MenuSub>
                <MenuSubTrigger icon={FolderInput}>{t('moveTo')}</MenuSubTrigger>
                <MenuSubContent>
                  <FolderItems
                    folders={folders}
                    current={file.folderId}
                    onPick={(folderId) => void actions.update([file.id], { folderId })}
                  />
                </MenuSubContent>
              </MenuSub>
            )}
            <MenuItem icon={Trash2} destructive onSelect={onRemove} data-testid="file-remove">
              {t('remove')}
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}

/** Ordner der Ablage als Menü-Einträge, ohne den aktuellen */
export function FolderItems({
  folders,
  current,
  onPick,
}: {
  folders: FileFolderDto[];
  current?: string | null;
  onPick: (id: string | null) => void;
}) {
  const t = useTranslations('files');
  return (
    <>
      {current !== null && <MenuItem onSelect={() => onPick(null)}>{t('noFolder')}</MenuItem>}
      {folders
        .filter((f) => f.id !== current)
        .map((f) => (
          <MenuItem key={f.id} onSelect={() => onPick(f.id)}>
            {f.name}
          </MenuItem>
        ))}
    </>
  );
}

/** Kleiner Dialog mit einem Namensfeld (Datei, Ordner) */
export function NameDialog({
  title,
  label,
  initial = '',
  submit,
  max = FILE_NAME_MAX,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  initial?: string;
  submit: string;
  max?: number;
  onSubmit: (name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useTranslations('files');
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} className="max-w-[400px]">
        <form
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || busy) return;
            setBusy(true);
            void onSubmit(name.trim()).then((ok) => (ok ? onClose() : setBusy(false)));
          }}
        >
          <input
            value={name}
            maxLength={max}
            onChange={(e) => setName(e.target.value)}
            // Nur den Namen markieren, die Endung bleibt beim Tippen stehen
            onFocus={(e) => {
              const dot = initial.lastIndexOf('.');
              e.target.setSelectionRange(0, dot > 0 ? dot : initial.length);
            }}
            aria-label={label}
            placeholder={label}
            className={inputClass}
            data-testid="files-name"
          />
          <DialogButtons>
            <button type="button" className={secondary} onClick={onClose}>
              {t('cancel')}
            </button>
            <button
              type="submit"
              className={primary}
              disabled={busy || !name.trim()}
              data-testid="files-name-save"
            >
              {submit}
            </button>
          </DialogButtons>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDialog({
  title,
  hint,
  onConfirm,
  onClose,
}: {
  title: string;
  hint: string;
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useTranslations('files');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={hint} className="max-w-[400px]">
        <DialogButtons>
          <button type="button" className={secondary} onClick={onClose}>
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={busy}
            className={cn(primary, 'bg-[var(--c-red)] hover:bg-[var(--c-red)] hover:opacity-90')}
            onClick={() => {
              setBusy(true);
              void onConfirm().then((ok) => (ok ? onClose() : setBusy(false)));
            }}
            data-testid="files-confirm"
          >
            {t('delete')}
          </button>
        </DialogButtons>
      </DialogContent>
    </Dialog>
  );
}

const DialogButtons = ({ children }: { children: ReactNode }) => (
  <div className="mt-4 flex justify-end gap-2">{children}</div>
);
