'use client';

import {
  dutiesOn,
  type FamilyChoreDto,
  type FamilyDto,
  type FamilyDuty,
  type FamilyPersonDto,
  type FamilyRewardDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { Check, Gift, MoreHorizontal, Pencil, Plus, Star, Undo2, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { addDays, localDay } from '@/components/database/views/dates';
import { allDone, applyCheck } from '@/lib/family';
import { PageIcon } from '../../page/page-icon';
import { colorVars } from '../../school/use-school';
import { Confetti } from '../../ui/confetti';
import { IconButton } from '../../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '../../ui/menu';
import { ContactAvatar } from '../contacts/contact-avatar';
import { ChoreDialog, RewardDialog, type Preset } from './chore-dialog';
import { BigCheck, quietButton } from './parts';
import { useDayFormat, type FamilyActions } from './use-family';
import { Pager } from './week';

const CHORES: [key: string, emoji: string, stars: number][] = [
  ['table', '🍽️', 1],
  ['trash', '🗑️', 2],
  ['dishes', '🧼', 2],
  ['room', '🧸', 2],
  ['pet', '🐾', 1],
  ['homework', '✏️', 1],
];
const REWARDS: [key: string, emoji: string, stars: number][] = [
  ['movie', '🎬', 10],
  ['ice', '🍦', 15],
  ['late', '🌙', 20],
  ['trip', '🎡', 50],
];

/** Haken setzen; wer damit alles geschafft hat, bekommt Konfetti */
export function useChecking(data: FamilyDto, day: string, today: string, actions: FamilyActions) {
  const [party, setParty] = useState(0);
  const check = (duty: FamilyDuty, personId: string, done: boolean) => {
    actions.check(duty, personId, done);
    const next = applyCheck(data, duty, personId, done);
    if (done && allDone(next, personId, day, today)) setParty((n) => n + 1);
  };
  return { check, party: party > 0 && <Confetti key={party} /> };
}

export function DutyRow({
  duty: d,
  person,
  people,
  disabled,
  onCheck,
  onEdit,
  large,
}: {
  duty: FamilyDuty;
  person: FamilyPersonDto | null;
  people: FamilyPersonDto[];
  disabled?: boolean;
  onCheck: (d: FamilyDuty, personId: string, done: boolean) => void;
  onEdit?: (c: FamilyChoreDto) => void;
  large?: boolean;
}) {
  const t = useTranslations('family');
  const by = people.find((p) => p.id === d.doneBy);
  const each = d.chore.turn === 'each' && d.chore.personIds.length > 1;
  const color = colorVars((by ?? person)?.color).fg;
  const body = (
    <>
      <BigCheck done={!!d.doneBy} color={color} size={large ? 34 : 28} />
      {d.chore.icon && <PageIcon icon={d.chore.icon} size={large ? 26 : 20} />}
      <span className="min-w-0 flex-1">
        <span className={cn('block break-words', d.doneBy && 'text-fg-muted line-through')}>
          {d.chore.title}
        </span>
        {by && by.id !== person?.id && (
          <span className="block text-[0.85em] text-fg-muted">
            {t('doneBy', { name: by.name })}
          </span>
        )}
      </span>
      {d.chore.stars > 0 && (
        <span className="flex shrink-0 items-center gap-0.5 text-[0.85em] tabular-nums text-fg-muted">
          {d.chore.stars}
          <Star className="size-3.5 fill-[var(--c-yellow)] text-[var(--c-yellow)]" />
        </span>
      )}
    </>
  );
  const button = cn(
    'flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-hover disabled:pointer-events-none disabled:opacity-60',
    large ? 'text-[1.05em]' : 'text-[14px]',
  );
  const props = {
    'data-testid': 'family-duty',
    'data-title': d.chore.title,
    'data-done': !!d.doneBy,
  };
  const choose = people.map((p) => (
    <MenuItem key={p.id} onSelect={() => onCheck(d, p.id, true)}>
      <span className="flex items-center gap-2">
        <ContactAvatar contact={p} size={20} />
        {p.name}
      </span>
    </MenuItem>
  ));
  return (
    <div className="flex items-center">
      {person || by ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={!!d.doneBy}
          disabled={disabled}
          onClick={() => onCheck(d, (by ?? person)!.id, !by)}
          className={button}
          {...props}
        >
          {body}
        </button>
      ) : (
        // Gehört niemandem: Wer es gemacht hat, bekommt die Sterne
        <Menu>
          <MenuTrigger asChild>
            <button type="button" disabled={disabled} className={button} {...props}>
              {body}
            </button>
          </MenuTrigger>
          <MenuContent>
            <MenuLabel>{t('whoDidIt')}</MenuLabel>
            {choose}
          </MenuContent>
        </Menu>
      )}
      {onEdit && (
        <Menu>
          <MenuTrigger asChild>
            <IconButton aria-label={t('more')} data-testid="family-duty-menu">
              <MoreHorizontal />
            </IconButton>
          </MenuTrigger>
          <MenuContent align="end">
            {person && !each && !disabled && (
              <>
                <MenuLabel>{t('someoneElse')}</MenuLabel>
                {choose}
                <MenuSeparator />
              </>
            )}
            <MenuItem icon={Pencil} onSelect={() => onEdit(d.chore)}>
              {t('edit')}
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}

export function Chores({
  data,
  day,
  today,
  onDay,
  actions,
  adding,
  onAdded,
}: {
  data: FamilyDto;
  day: string;
  today: string;
  onDay: (day: string) => void;
  actions: FamilyActions;
  /** Dialog für eine neue Aufgabe offen (Knopf oben) */
  adding: boolean;
  onAdded: () => void;
}) {
  const t = useTranslations('family');
  const fmt = useDayFormat();
  const { people } = data;
  const [chore, setChore] = useState<FamilyChoreDto | Preset | null>(null);
  const [reward, setReward] = useState<FamilyRewardDto | Preset | 'new' | null>(null);
  const { check, party } = useChecking(data, day, today, actions);
  const duties = dutiesOn(data.chores, data.checks, day, today);
  const open = duties.filter((d) => !d.personId);
  const summary = (c: FamilyChoreDto) =>
    [
      c.weekdays.length === 7
        ? t('repeatKinds.daily')
        : c.weekdays.length
          ? c.weekdays.map((d) => fmt.weekday(d, 'short')).join(', ')
          : fmt.short(c.startDay),
      c.personIds.length
        ? c.personIds
            .map((id) => people.find((p) => p.id === id)?.name)
            .filter(Boolean)
            .join(c.turn === 'each' ? ', ' : ' → ')
        : t('whoever'),
    ].join(' · ');
  const presets = (list: typeof CHORES, kind: 'chores' | 'rewards', pick: (p: Preset) => void) => (
    <div className="mt-3 flex flex-wrap gap-2">
      {list.map(([key, emoji, stars]) => (
        <button
          key={key}
          type="button"
          onClick={() =>
            pick({
              title: t(`presets.${kind}.${key}`),
              icon: { type: 'emoji', value: emoji },
              stars,
            })
          }
          className="flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] hover:bg-hover touch:h-11"
          data-testid={`family-preset-${key}`}
        >
          <span aria-hidden>{emoji}</span>
          {t(`presets.${kind}.${key}`)}
        </button>
      ))}
    </div>
  );
  const box = 'rounded-2xl border border-border bg-bg-elevated p-3';
  const heading = 'flex items-center gap-2 text-[15px] font-semibold';

  return (
    <div>
      <Pager
        title={day === today ? t('today') : fmt.long(day)}
        hint={day === today ? fmt.long(day) : undefined}
        onStep={(n) => onDay(addDays(day, n))}
        onToday={() => onDay(today)}
        today={day === today}
      />
      {data.chores.length === 0 ? (
        <div className={cn(box, 'p-5')}>
          <h3 className="text-[16px] font-semibold">{t('choresEmpty')}</h3>
          <p className="mt-1 max-w-[560px] text-[14px] text-fg-muted">{t('choresEmptyText')}</p>
          {presets(CHORES, 'chores', setChore)}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {people.map((p) => {
            const mine = duties.filter((d) => d.personId === p.id);
            const done = mine.filter((d) => d.doneBy).length;
            const tint = colorVars(p.color);
            return (
              <section
                key={p.id}
                className="jt-app-card !transform-none p-3"
                style={{ ['--app' as string]: tint.fg }}
                data-testid="family-chores"
                data-name={p.name}
              >
                <div className="mb-1.5 flex items-center gap-2.5 px-1">
                  <ContactAvatar contact={p} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{p.name}</span>
                    <span className="block text-[12px] text-fg-muted">
                      {mine.length
                        ? done === mine.length
                          ? t('allDone')
                          : t('progress', { done, total: mine.length })
                        : t('free')}
                    </span>
                  </span>
                  <span
                    className="flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--c-yellow)_18%,transparent)] px-2.5 py-1 text-[14px] font-semibold tabular-nums"
                    data-testid="family-stars"
                  >
                    {p.stars}
                    <Star
                      className="size-4 fill-[var(--c-yellow)] text-[var(--c-yellow)]"
                      aria-label={t('stars')}
                    />
                  </span>
                </div>
                {mine.length > 0 && (
                  <div className="mx-1 mb-1.5 h-1.5 overflow-hidden rounded-full bg-hover">
                    <div
                      className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                      style={{ width: `${(done / mine.length) * 100}%`, background: tint.fg }}
                    />
                  </div>
                )}
                {mine.map((d) => (
                  <DutyRow
                    key={`${d.chore.id}${d.day}`}
                    duty={d}
                    person={p}
                    people={people}
                    disabled={day > today}
                    onCheck={check}
                    onEdit={setChore}
                  />
                ))}
              </section>
            );
          })}
          {open.length > 0 && (
            <section className={box} data-testid="family-chores" data-name="">
              <div className="mb-1.5 flex items-center gap-2.5 px-1">
                <span className="flex size-9 items-center justify-center rounded-full bg-hover text-fg-muted">
                  <Users className="size-5" />
                </span>
                <span className="text-[15px] font-semibold">{t('whoever')}</span>
              </div>
              {open.map((d) => (
                <DutyRow
                  key={`${d.chore.id}${d.day}`}
                  duty={d}
                  person={null}
                  people={people}
                  disabled={day > today}
                  onCheck={check}
                  onEdit={setChore}
                />
              ))}
            </section>
          )}
        </div>
      )}

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h3 className={heading}>
            <Gift className="size-4 text-[var(--c-pink)]" />
            {t('rewards')}
          </h3>
          <button
            type="button"
            onClick={() => setReward('new')}
            className={quietButton}
            data-testid="family-reward-new"
          >
            <Plus />
            {t('newReward')}
          </button>
        </div>
        {data.rewards.length === 0 ? (
          <>
            <p className="mt-1 text-[14px] text-fg-muted">{t('rewardsEmpty')}</p>
            {presets(REWARDS, 'rewards', setReward)}
          </>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.rewards.map((r) => (
              <RewardCard
                key={r.id}
                reward={r}
                people={people}
                actions={actions}
                onEdit={setReward}
              />
            ))}
          </div>
        )}
        {data.redeemed.length > 0 && (
          <ul className="mt-4 flex flex-col gap-1" aria-label={t('redeemed')}>
            {data.redeemed.map((r) => (
              <li
                key={r.id}
                className="flex min-h-8 items-center gap-2 text-[13px] text-fg-muted"
                data-testid="family-redeemed"
              >
                <Check className="size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {t('redeemedBy', {
                    name: people.find((p) => p.id === r.personId)?.name ?? '',
                    title: r.title,
                    day: fmt.short(localDay(new Date(r.at))),
                  })}
                </span>
                <IconButton
                  aria-label={t('undoRedeem')}
                  title={t('undoRedeem')}
                  onClick={() => actions.undoRedeem(r.id)}
                  data-testid="family-redeem-undo"
                >
                  <Undo2 />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.chores.length > 0 && (
        <section className="mt-8">
          <h3 className={heading}>{t('plan')}</h3>
          <ul className="mt-2 divide-y divide-border">
            {data.chores.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setChore(c)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left hover:bg-hover"
                  data-testid="family-chore"
                  data-title={c.title}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center">
                    {c.icon && <PageIcon icon={c.icon} size={20} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px]">{c.title}</span>
                    <span className="block truncate text-[12px] text-fg-muted">{summary(c)}</span>
                  </span>
                  <Pencil className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(chore || adding) && (
        <ChoreDialog
          chore={chore && 'id' in chore ? chore : null}
          preset={chore && !('id' in chore) ? chore : undefined}
          people={people}
          today={today}
          actions={actions}
          onClose={() => {
            setChore(null);
            onAdded();
          }}
        />
      )}
      {reward && (
        <RewardDialog
          reward={reward !== 'new' && 'id' in reward ? reward : null}
          preset={reward !== 'new' && !('id' in reward) ? reward : undefined}
          actions={actions}
          onClose={() => setReward(null)}
        />
      )}
      {party}
    </div>
  );
}

function RewardCard({
  reward: r,
  people,
  actions,
  onEdit,
}: {
  reward: FamilyRewardDto;
  people: FamilyPersonDto[];
  actions: FamilyActions;
  onEdit: (r: FamilyRewardDto) => void;
}) {
  const t = useTranslations('family');
  const able = people.filter((p) => p.stars >= r.cost);
  // Wer am nächsten dran ist, sieht, wie viel noch fehlt
  const best = [...people].sort((a, b) => b.stars - a.stars)[0];
  return (
    <div
      className="flex items-center gap-3 rounded-2xl border border-border p-3"
      data-testid="family-reward"
      data-title={r.title}
    >
      <button
        type="button"
        onClick={() => onEdit(r)}
        aria-label={t('editReward')}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-hover hover:bg-active"
      >
        {r.icon ? <PageIcon icon={r.icon} size={24} /> : <Gift className="size-5 text-fg-muted" />}
      </button>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{r.title}</span>
        <span className="flex items-center gap-1 text-[12px] tabular-nums text-fg-muted">
          {r.cost}
          <Star className="size-3 fill-[var(--c-yellow)] text-[var(--c-yellow)]" />
          {!able.length && best && (
            <span className="truncate">
              · {t('missing', { name: best.name, stars: r.cost - best.stars })}
            </span>
          )}
        </span>
      </span>
      {able.length > 0 && (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              disabled={actions.busy}
              className="h-8 shrink-0 rounded-lg bg-accent px-3 text-[13px] font-medium text-white hover:bg-accent-hover touch:h-10"
              data-testid="family-redeem"
            >
              {t('redeem')}
            </button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuLabel>{t('redeemFor')}</MenuLabel>
            {able.map((p) => (
              <MenuItem key={p.id} onSelect={() => actions.redeem(r.id, p.id)}>
                {t('withStars', { name: p.name, stars: p.stars })}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}
