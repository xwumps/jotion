'use client';

import type { ContactDto } from '@jotion/shared';
import { cn } from '@jotion/ui';
import {
  Cake,
  Contact as ContactIcon,
  Download,
  FileUp,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api-client';
import {
  byLetter,
  contactGroups,
  contactHref,
  filterContacts,
  upcomingBirthdays,
} from '@/lib/contacts';
import { toolHref } from '@/lib/tools';
import { Dialog, DialogContent } from '../../ui/dialog';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../ui/menu';
import { ToolPage } from '../tool-page';
import { localDay } from '../use-habits';
import { ContactAvatar } from './contact-avatar';
import { ContactDetail } from './contact-detail';
import { ContactDialog, primaryButton } from './contact-dialog';
import { ContactsOverview } from './contacts-overview';
import { ImportDialog } from './import-dialog';
import { useContactActions, useContacts } from './use-contacts';

const APP = { ['--app' as string]: 'var(--c-pink)' };
/** So viele Tage vorher steht der Geburtstag schon in der Liste */
const SOON = 14;

const WIDE = '(min-width: 1024px)';
const onWidth = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

/** Liste links, Person oder Übersicht rechts; auf schmalen Bildschirmen eins nach dem anderen */
export function ContactsView({ ws }: { ws: string }) {
  const t = useTranslations('contacts');
  const wide = useSyncExternalStore(
    onWidth,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
  const query = useContacts(ws);
  const actions = useContactActions(ws);
  const today = localDay();
  const [text, setText] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ contact: ContactDto | null; name?: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<ContactDto | null>(null);

  // Die gewählte Person steht in der Adresse: Zurück führt zur Liste, Links gehen direkt hin
  const id = useSearchParams().get('contact');
  const open = (next: string | null) => {
    if (next !== id)
      window.history.pushState(null, '', next ? contactHref(ws, next) : toolHref(ws, 'contacts'));
  };

  const contacts = useMemo(() => query.data ?? [], [query.data]);
  const groups = useMemo(() => contactGroups(contacts), [contacts]);
  const activeGroup = group && groups.includes(group) ? group : null;
  const shown = useMemo(
    () => filterContacts(contacts, text, activeGroup),
    [contacts, text, activeGroup],
  );
  const selected = contacts.find((c) => c.id === id) ?? null;
  const missing = !!id && !!query.data && !selected;

  const talked = (c: ContactDto) => {
    actions.update.mutate({ id: c.id, lastContact: today });
    toast.success(t('talkedDone', { name: c.name }), {
      action: {
        label: t('undo'),
        onClick: () => actions.update.mutate({ id: c.id, lastContact: c.lastContact }),
      },
    });
  };
  const overview = (compact: boolean) => (
    <ContactsOverview
      contacts={contacts}
      today={today}
      compact={compact}
      onOpen={open}
      onTalked={talked}
    />
  );
  const quickAdd = (name: string) =>
    actions.create.mutate(
      { name },
      {
        onSuccess: (c) => {
          setText('');
          setGroup(null);
          open(c.id);
        },
      },
    );

  const empty = !!query.data && !contacts.length;
  const showList = wide || (!selected && !missing);
  const showMain = wide || !showList;
  return (
    <ToolPage
      ws={ws}
      id="contacts"
      wide
      actions={
        <>
          <Menu>
            <MenuTrigger asChild>
              <IconButton className="size-8" aria-label={t('more')} data-testid="contacts-menu">
                <MoreHorizontal />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                icon={FileUp}
                onSelect={() => setImporting(true)}
                data-testid="contacts-import-open"
              >
                {t('import')}
              </MenuItem>
              <MenuItem
                icon={Download}
                disabled={!contacts.length}
                onSelect={() => window.location.assign(`/api/workspaces/${ws}/contacts/export`)}
                data-testid="contacts-export"
              >
                {t('export')}
              </MenuItem>
            </MenuContent>
          </Menu>
          <button
            type="button"
            onClick={() => setDialog({ contact: null })}
            className="flex h-8 items-center gap-1 rounded-lg bg-accent pl-2 pr-3 text-[13px] font-medium text-white hover:bg-accent-hover touch:h-9"
            data-testid="contacts-add"
          >
            <Plus className="size-4" />
            {t('add')}
          </button>
        </>
      }
    >
      {query.isError ? (
        <p className="px-12 py-8 text-[14px] text-fg-muted">{errorMessage(query.error)}</p>
      ) : empty ? (
        <Empty onAdd={() => setDialog({ contact: null })} onImport={() => setImporting(true)} />
      ) : (
        <div className="relative min-h-[440px] flex-1" style={APP}>
          <div className="absolute inset-0 flex">
            {showList && (
              <List
                loading={!query.data}
                contacts={shown}
                all={contacts}
                groups={groups}
                group={activeGroup}
                text={text}
                selected={selected?.id ?? null}
                today={today}
                pending={actions.create.isPending}
                top={!wide && !text && !activeGroup ? overview(true) : null}
                onText={setText}
                onGroup={setGroup}
                onOpen={open}
                onCreate={quickAdd}
              />
            )}
            {showMain && (
              <main
                // Neue Person: wieder oben anfangen
                key={selected?.id ?? 'overview'}
                className="min-w-0 motion-safe:[animation:jt-fade-in_160ms_ease-out] flex-1 overflow-y-auto lg:border-l lg:border-border"
              >
                {selected ? (
                  <ContactDetail
                    ws={ws}
                    contact={selected}
                    today={today}
                    actions={actions}
                    onEdit={() => setDialog({ contact: selected })}
                    onDelete={() => setDeleting(selected)}
                    onTalked={() => talked(selected)}
                    onGroup={(g) => {
                      setText('');
                      setGroup(g);
                      if (!wide) open(null);
                    }}
                    onBack={() => open(null)}
                  />
                ) : missing ? (
                  <div className="px-6 py-20 text-center" data-testid="contact-missing">
                    <p className="text-[15px] text-fg-muted">{t('gone')}</p>
                    <button
                      type="button"
                      onClick={() => open(null)}
                      className={cn(primaryButton, 'mx-auto mt-4')}
                    >
                      {t('overview')}
                    </button>
                  </div>
                ) : (
                  query.data && (
                    <div className="mx-auto w-full max-w-[760px] px-8 pb-16 pt-4">
                      {overview(false)}
                    </div>
                  )
                )}
              </main>
            )}
          </div>
        </div>
      )}

      {dialog && (
        <ContactDialog
          ws={ws}
          contact={dialog.contact}
          name={dialog.name}
          groups={groups}
          actions={actions}
          onSaved={(c) => {
            setDialog(null);
            open(c.id);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {importing && <ImportDialog ws={ws} onClose={() => setImporting(false)} />}
      {deleting && (
        <Dialog open onOpenChange={(o) => !o && setDeleting(null)}>
          <DialogContent
            title={t('deleteTitle', { name: deleting.name })}
            description={t('deleteHint')}
            className="max-w-[380px]"
          >
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="h-9 rounded-lg px-3 text-[14px] text-fg-muted hover:bg-hover touch:h-11"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={actions.remove.isPending}
                onClick={() =>
                  actions.remove.mutate(deleting.id, {
                    onSuccess: () => {
                      setDeleting(null);
                      open(null);
                    },
                  })
                }
                className="h-9 rounded-lg bg-[var(--c-red)] px-3.5 text-[14px] font-medium text-white hover:brightness-95 disabled:opacity-50 touch:h-11"
                data-testid="contact-delete-confirm"
              >
                {t('delete')}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </ToolPage>
  );
}

function List({
  loading,
  contacts,
  all,
  groups,
  group,
  text,
  selected,
  today,
  pending,
  top,
  onText,
  onGroup,
  onOpen,
  onCreate,
}: {
  loading: boolean;
  contacts: ContactDto[];
  all: ContactDto[];
  groups: string[];
  group: string | null;
  text: string;
  selected: string | null;
  today: string;
  pending: boolean;
  top: React.ReactNode;
  onText: (v: string) => void;
  onGroup: (g: string | null) => void;
  onOpen: (id: string) => void;
  onCreate: (name: string) => void;
}) {
  const t = useTranslations('contacts');
  const locale = useLocale();
  const letters = useMemo(() => byLetter(contacts, locale), [contacts, locale]);
  const soon = useMemo(
    () =>
      new Map(
        upcomingBirthdays(all, today)
          .filter((b) => b.next.days <= SOON)
          .map((b) => [b.contact.id, b.next.days]),
      ),
    [all, today],
  );
  const scroller = useRef<HTMLDivElement>(null);
  const name = text.trim();
  return (
    <section className="flex w-full shrink-0 flex-col lg:w-[340px]" aria-label={t('list')}>
      <div className="shrink-0 px-4 pb-2 pt-1">
        <label className="flex h-9 items-center gap-2 rounded-xl bg-hover px-3 focus-within:shadow-[0_0_0_2px_color-mix(in_srgb,var(--app)_45%,transparent)] touch:h-11">
          <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
          <input
            type="search"
            value={text}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !name) return;
              if (contacts[0]) onOpen(letters[0]![1][0]!.id);
              else if (!pending) onCreate(name);
            }}
            maxLength={200}
            placeholder={t('search', { count: all.length })}
            aria-label={t('searchLabel')}
            className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle touch:text-[16px] [&::-webkit-search-cancel-button]:hidden"
            data-testid="contacts-search"
          />
          {text && (
            <button type="button" aria-label={t('clear')} onClick={() => onText('')}>
              <X className="size-4 text-fg-subtle" />
            </button>
          )}
        </label>
        {groups.length > 0 && (
          <div className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {[null, ...groups].map((g) => (
              <button
                key={g ?? ''}
                type="button"
                aria-pressed={group === g}
                onClick={() => onGroup(g)}
                className={cn(
                  'h-7 shrink-0 rounded-full border px-3 text-[13px] transition-colors touch:h-9',
                  group === g
                    ? 'border-transparent bg-[color-mix(in_srgb,var(--app)_20%,transparent)] font-medium'
                    : 'border-border text-fg-muted hover:bg-hover',
                )}
                data-testid="contacts-group"
              >
                {g ?? t('all')}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={scroller} className="absolute inset-0 overflow-y-auto pb-10 pl-2 pr-7">
          {top && <div className="mb-3 px-2 pt-1">{top}</div>}
          {loading && (
            <div className="animate-pulse space-y-3 px-2 pt-2" aria-hidden>
              {Array.from({ length: 7 }, (_, i) => (
                <div key={i} className="h-10 rounded-xl bg-hover" />
              ))}
            </div>
          )}
          {!loading && !contacts.length && (
            <div className="px-2 py-8 text-center">
              <p className="text-[14px] text-fg-muted">{t('noMatch')}</p>
              {name && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onCreate(name)}
                  className={cn(primaryButton, 'mx-auto mt-3 max-w-full')}
                  data-testid="contacts-quick-add"
                >
                  <Plus className="shrink-0" />
                  <span className="truncate">{t('createNamed', { name })}</span>
                </button>
              )}
            </div>
          )}
          {letters.map(([letter, list]) => (
            <section key={letter} data-letter-section={letter}>
              <h3 className="sticky top-0 z-[1] bg-bg px-2 py-1 text-[12px] font-semibold text-[var(--app)]">
                {letter}
              </h3>
              <ul>
                {list.map((c) => {
                  const days = soon.get(c.id);
                  const line = c.nickname ?? c.groups.join(', ');
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => onOpen(c.id)}
                        aria-current={c.id === selected || undefined}
                        className={cn(
                          'flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left transition-colors',
                          c.id === selected
                            ? 'bg-[color-mix(in_srgb,var(--app)_13%,transparent)]'
                            : 'hover:bg-hover',
                        )}
                        data-testid="contact-row"
                        data-name={c.name}
                      >
                        <ContactAvatar contact={c} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium leading-5">
                            {c.name}
                          </span>
                          {days !== undefined ? (
                            <span className="flex items-center gap-1 text-[12px] leading-4 text-[var(--app)]">
                              <Cake className="size-3" aria-hidden />
                              {t('birthdayIn', { in: t('in', { days }) })}
                            </span>
                          ) : (
                            line && (
                              <span className="block truncate text-[12px] leading-4 text-fg-muted">
                                {line}
                              </span>
                            )
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        {letters.length > 1 && (
          <LetterRail
            letters={letters.map(([l]) => l)}
            onPick={(l) => {
              const box = scroller.current;
              const el = box?.querySelector<HTMLElement>(`[data-letter-section="${l}"]`);
              if (box && el) box.scrollTop = el.offsetTop;
            }}
          />
        )}
      </div>
    </section>
  );
}

/** Buchstaben am Rand: antippen oder mit dem Finger darüberstreichen */
function LetterRail({ letters, onPick }: { letters: string[]; onPick: (l: string) => void }) {
  const t = useTranslations('contacts');
  const last = useRef('');
  const scrub = (e: PointerEvent) => {
    const at = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('[data-letter]')?.dataset.letter;
    if (!at || at === last.current) return;
    last.current = at;
    onPick(at);
  };
  return (
    <nav
      aria-label={t('letters')}
      className="absolute inset-y-0 right-0 z-[2] flex w-7 touch-none select-none flex-col items-center justify-center py-2"
      onPointerDown={(e) => {
        last.current = '';
        // Sonst bleibt der Finger am ersten Buchstaben hängen
        (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
        scrub(e);
      }}
      onPointerMove={(e) => e.buttons > 0 && scrub(e)}
      data-testid="contacts-letters"
    >
      {letters.map((l) => (
        <button
          key={l}
          type="button"
          data-letter={l}
          onClick={() => onPick(l)}
          className="flex max-h-6 min-h-0 w-full flex-1 items-center justify-center text-[11px] font-semibold leading-none text-fg-subtle transition-colors hover:text-[var(--app)]"
        >
          {l}
        </button>
      ))}
    </nav>
  );
}

function Empty({ onAdd, onImport }: { onAdd: () => void; onImport: () => void }) {
  const t = useTranslations('contacts');
  const faces = [
    { name: 'Alex', color: 'blue', icon: { type: 'emoji', value: '🦊' } },
    { name: 'Kim', color: 'pink', icon: null },
    { name: 'Mia', color: 'green', icon: { type: 'emoji', value: '🌻' } },
  ] as const;
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center px-6 pb-24 pt-10 text-center"
      style={APP}
      data-testid="contacts-empty"
    >
      <div className="mb-7 flex items-center" aria-hidden>
        {faces.map((f, i) => (
          <ContactAvatar
            key={f.name}
            contact={f}
            size={i === 1 ? 96 : 72}
            className={cn(
              'shadow-popover ring-4 ring-bg',
              i === 1 ? 'z-[1] -mx-3' : 'translate-y-2',
            )}
          />
        ))}
      </div>
      <h2 className="text-balance text-[20px] font-semibold">{t('emptyTitle')}</h2>
      <p className="mt-2 max-w-[440px] text-balance text-[15px] text-fg-muted">{t('empty')}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" className={primaryButton} onClick={onAdd}>
          <ContactIcon />
          {t('addFirst')}
        </button>
        <button
          type="button"
          onClick={onImport}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-border px-3.5 text-[14px] font-medium hover:bg-hover touch:h-11"
        >
          <FileUp className="size-4" />
          {t('import')}
        </button>
      </div>
    </div>
  );
}
