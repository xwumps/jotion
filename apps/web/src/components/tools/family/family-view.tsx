'use client';

import type { FamilyEventDto, FamilyPersonDto } from '@jotion/shared';
import { MonitorSmartphone, Plus, UserPlus, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { addDays, weekStart } from '@/components/database/views/dates';
import { errorMessage } from '@/lib/api-client';
import { freeColor } from '@/lib/family';
import { useIsNarrow } from '@/lib/touch';
import { useMembers } from '../../database/use-database';
import { IconButton } from '../../ui/icon-button';
import { Tooltip } from '../../ui/tooltip';
import { Segmented } from '../charts/segmented';
import { ContactAvatar } from '../contacts/contact-avatar';
import { ToolPage } from '../tool-page';
import { useToday } from '../use-habits';
import { Board } from './board';
import { Chores } from './chores';
import { EventDialog, type EventDraft } from './event-dialog';
import { field, primaryButton, secondaryButton } from './parts';
import { PersonDialog } from './person-dialog';
import { QuickLine } from './quick-line';
import { useFamily, useFamilyActions, type FamilyActions } from './use-family';
import { Wall } from './wall';
import { Week } from './week';

const TABS = ['week', 'chores', 'board'] as const;
type Tab = (typeof TABS)[number];
const never = () => () => undefined;

/** Welcher Tag heute ist, weiß nur der Browser: Der Server zeichnet deshalb nur den Rahmen */
export function FamilyView({ ws }: { ws: string }) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return ready ? (
    <Family ws={ws} />
  ) : (
    <ToolPage ws={ws} id="family" wide>
      {null}
    </ToolPage>
  );
}

function Family({ ws }: { ws: string }) {
  const t = useTranslations('family');
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const today = useToday();
  const asked = params.get('day');
  const first =
    asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : null;
  // null: immer heute, auch nach Mitternacht
  const [monday, setMonday] = useState<string | null>(first && weekStart(first));
  const [picked, setPicked] = useState<string | null>(null);
  const wall = params.has('wall');
  const tab = TABS.find((x) => x === params.get('tab')) ?? 'week';
  // Auf dem Handy zählen heute und die nächsten Tage, am Computer die Kalenderwoche
  const home = useIsNarrow() ? today : weekStart(today);
  const start = monday ?? home;
  const day = picked ?? today;
  const [from, to] = wall
    ? [today, addDays(today, 1)]
    : tab === 'chores'
      ? [day, day]
      : [start, addDays(start, 6)];
  const query = useFamily(ws, from, to, wall);
  const actions = useFamilyActions(ws);
  const data = query.data;
  const [person, setPerson] = useState<FamilyPersonDto | 'new' | null>(null);
  const [event, setEvent] = useState<{
    event: FamilyEventDto | null;
    draft?: EventDraft;
    day: string;
  } | null>(null);
  const [adding, setAdding] = useState(false);
  // Beim ersten Besuch bleibt die Einrichtung offen, bis alle da sind
  const [setup, setSetup] = useState(false);
  const starting = !!data && (setup || !data.people.length);

  const newEvent = (draft: EventDraft) => setEvent({ event: null, draft, day: draft.day });
  const shown = tab === 'chores' ? day : today >= from && today <= to ? today : from;

  return (
    <ToolPage
      ws={ws}
      id="family"
      wide
      actions={
        data &&
        !starting && (
          <>
            <Tooltip label={t('wall')}>
              <IconButton
                className="size-8"
                aria-label={t('wall')}
                onClick={() => router.push(`${path}?wall=1`)}
                data-testid="family-wall-open"
              >
                <MonitorSmartphone />
              </IconButton>
            </Tooltip>
            <Tooltip label={t('addPerson')}>
              <IconButton
                className="size-8"
                aria-label={t('addPerson')}
                onClick={() => setPerson('new')}
                data-testid="family-person-new"
              >
                <UserPlus />
              </IconButton>
            </Tooltip>
            <button
              type="button"
              className={primaryButton}
              onClick={() => (tab === 'week' ? newEvent({ day: shown }) : setAdding(true))}
              data-testid="family-new"
            >
              <Plus />
              <span className="max-sm:hidden">
                {t(tab === 'week' ? 'newEvent' : tab === 'chores' ? 'newChore' : 'newNote')}
              </span>
            </button>
          </>
        )
      }
    >
      <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 pb-16 pt-3 sm:px-8">
        {query.isError && !data && (
          <p role="alert" className="py-16 text-center text-[14px] text-fg-muted">
            {errorMessage(query.error)}
          </p>
        )}
        {!data && !query.isError && (
          <div className="h-[420px] animate-pulse rounded-2xl bg-hover" aria-busy="true" />
        )}
        {starting && (
          <Setup
            people={data.people}
            actions={actions}
            onAdd={() => setSetup(true)}
            onDone={() => setSetup(false)}
          />
        )}
        {data && !starting && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3 max-sm:[&>div]:w-full">
              <Segmented<Tab>
                value={tab}
                options={TABS.map((x) => ({ value: x, label: t(`tabs.${x}`) }))}
                onChange={(v) => router.replace(v === 'week' ? path : `${path}?tab=${v}`)}
                label={t('view')}
                testId="family-tab"
              />
              {/* Am Computer stehen die Personen als Spalten in der Woche */}
              <div className="flex flex-wrap gap-1 sm:hidden">
                {data.people.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPerson(p)}
                    aria-label={p.name}
                    className="rounded-full p-1"
                  >
                    <ContactAvatar contact={p} size={32} />
                  </button>
                ))}
              </div>
            </div>
            {tab === 'week' && (
              <>
                <QuickLine
                  people={data.people}
                  today={today}
                  actions={actions}
                  onDetails={newEvent}
                  onAdded={(d) => (d < start || d > addDays(start, 6)) && setMonday(weekStart(d))}
                />
                <Week
                  ws={ws}
                  data={data}
                  start={start}
                  home={home}
                  today={today}
                  onStart={(m) => setMonday(m === home ? null : m)}
                  onOpen={(e, d) => setEvent({ event: e, day: d })}
                  onNew={newEvent}
                  onPerson={setPerson}
                />
              </>
            )}
            {tab === 'chores' && (
              <Chores
                data={data}
                day={day}
                today={today}
                onDay={(d) => setPicked(d === today ? null : d)}
                actions={actions}
                adding={adding}
                onAdded={() => setAdding(false)}
              />
            )}
            {tab === 'board' && (
              <Board
                data={data}
                actions={actions}
                adding={adding}
                onAdd={() => setAdding(true)}
                onClose={() => setAdding(false)}
              />
            )}
          </>
        )}
      </div>
      {data && person && (
        <PersonDialog
          person={person === 'new' ? null : person}
          people={data.people}
          actions={actions}
          onClose={() => setPerson(null)}
        />
      )}
      {data && event && (
        <EventDialog
          {...event}
          people={data.people}
          actions={actions}
          onClose={() => setEvent(null)}
        />
      )}
      {data && wall && !starting && (
        <Wall
          ws={ws}
          data={data}
          today={today}
          actions={actions}
          onClose={() => router.replace(path)}
        />
      )}
    </ToolPage>
  );
}

/** Erster Besuch: Wer gehört dazu? Mitglieder mit einem Tipp, Kinder ohne Konto per Name */
function Setup({
  people,
  actions,
  onAdd,
  onDone,
}: {
  people: FamilyPersonDto[];
  actions: FamilyActions;
  onAdd: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('family');
  const [name, setName] = useState('');
  const members = (useMembers(actions.ws).data ?? []).filter(
    (m) => !m.guest && !people.some((p) => p.userId === m.userId),
  );
  const add = (who: string, userId: string | null = null) => {
    onAdd();
    actions.save('people', null, { name: who, color: freeColor(people), userId }, () =>
      // Schon den nächsten Namen getippt? Dann bleibt er stehen
      setName((n) => (n.trim() === who ? '' : n)),
    );
  };
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center pb-16 text-center"
      data-testid="family-setup"
    >
      <span className="flex size-16 items-center justify-center rounded-2xl bg-[var(--cb-orange)] text-[var(--c-orange)]">
        <UsersRound className="size-8" />
      </span>
      <h2 className="mt-5 text-[22px] font-semibold tracking-tight">{t('setupTitle')}</h2>
      <p className="mx-auto mt-1.5 max-w-[440px] text-balance text-[15px] text-fg-muted">
        {t('setupText')}
      </p>
      {people.length > 0 && (
        <ul className="mt-6 flex flex-wrap justify-center gap-4">
          {people.map((p) => (
            <li key={p.id} className="flex w-16 flex-col items-center gap-1.5">
              <ContactAvatar contact={p} size={52} />
              <span className="w-full truncate text-[13px]">{p.name}</span>
            </li>
          ))}
        </ul>
      )}
      {members.length > 0 && (
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {members.map((m) => (
            <button
              key={m.userId}
              type="button"
              disabled={actions.busy}
              onClick={() => add(m.name.split(' ')[0]!.slice(0, 60), m.userId)}
              className="flex h-10 items-center gap-1.5 rounded-full border border-dashed border-border px-4 text-[14px] hover:bg-hover disabled:opacity-50 touch:h-11"
              data-testid="family-setup-member"
            >
              <Plus className="size-4" />
              {m.name}
            </button>
          ))}
        </div>
      )}
      <form
        method="post"
        className="mt-5 flex w-full max-w-[340px] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !actions.busy) add(name.trim());
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoComplete="off"
          placeholder={t('setupName')}
          aria-label={t('name')}
          className={field}
          data-testid="family-setup-name"
        />
        <button
          type="submit"
          disabled={!name.trim() || actions.busy}
          className={`${secondaryButton} !h-9 touch:!h-11`}
          data-testid="family-setup-add"
        >
          {t('add')}
        </button>
      </form>
      {people.length > 0 && (
        <button
          type="button"
          onClick={onDone}
          className={`${primaryButton} mt-7 !h-10 !px-6 touch:!h-11`}
          data-testid="family-setup-done"
        >
          {t('setupDone')}
        </button>
      )}
    </div>
  );
}
