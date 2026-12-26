'use client';

import {
  isoWeekday,
  type FamilyChoreDto,
  type FamilyPersonDto,
  type FamilyRewardDto,
  type FamilyTurn,
  type PageIcon,
} from '@jotion/shared';
import { Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { isTouchDevice } from '@/lib/touch';
import { PageIcon as Icon } from '../../page/page-icon';
import { DateField } from '../../ui/date-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Segmented } from '../charts/segmented';
import {
  caption,
  dialogClass,
  dialogFooter,
  IconButtonPicker,
  NumberInput,
  PeoplePicker,
  primaryButton,
  RemoveButton,
  WeekdayPicker,
} from './parts';
import type { FamilyActions } from './use-family';

export interface Preset {
  title: string;
  icon: PageIcon | null;
  /** Sterne oder Preis */
  stars: number;
}

export function ChoreDialog({
  chore,
  preset,
  people,
  today,
  actions,
  onClose,
}: {
  chore: FamilyChoreDto | null;
  preset?: Preset;
  people: FamilyPersonDto[];
  today: string;
  actions: FamilyActions;
  onClose: () => void;
}) {
  const t = useTranslations('family');
  const [title, setTitle] = useState(chore?.title ?? preset?.title ?? '');
  const [icon, setIcon] = useState(chore?.icon ?? preset?.icon ?? null);
  const [personIds, setPersonIds] = useState(chore?.personIds ?? []);
  const [turn, setTurn] = useState<FamilyTurn>(chore?.turn ?? 'day');
  const [once, setOnce] = useState(chore ? !chore.weekdays.length : false);
  const [weekdays, setWeekdays] = useState(
    chore?.weekdays.length ? chore.weekdays : [isoWeekday(today)],
  );
  const [startDay, setStartDay] = useState(chore?.startDay ?? today);
  const [stars, setStars] = useState(chore?.stars ?? preset?.stars ?? 1);
  const valid = !!title.trim() && (once || weekdays.length > 0);
  const turns: FamilyTurn[] = once ? ['day', 'each'] : ['day', 'week', 'each'];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(chore ? 'editChore' : 'newChore')}
        className={dialogClass}
        data-testid="family-chore-dialog"
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || actions.busy) return;
            const body = {
              title: title.trim(),
              icon,
              personIds,
              turn: once && turn === 'week' ? ('day' as const) : turn,
              weekdays: once ? [] : weekdays,
              startDay,
              stars,
            };
            actions.save('chores', chore?.id ?? null, body, onClose);
          }}
        >
          <div className="flex items-end gap-3">
            <IconButtonPicker ws={actions.ws} icon={icon} onChange={setIcon}>
              {icon && <Icon icon={icon} size={28} />}
            </IconButtonPicker>
            <div className="min-w-0 flex-1">
              <Field
                label={t('chore')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                autoComplete="off"
                autoFocus={!chore && !isTouchDevice()}
                placeholder={t('chorePlaceholder')}
                className="touch:h-11 touch:text-[16px]"
                data-testid="family-chore-title"
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Segmented
              value={once ? 'once' : 'weekly'}
              options={[
                { value: 'weekly', label: t('everyWeek') },
                { value: 'once', label: t('once') },
              ]}
              onChange={(v) => setOnce(v === 'once')}
              label={t('repeat')}
              testId="family-chore"
            />
            {!once && (
              <WeekdayPicker value={weekdays} onChange={setWeekdays} label={t('weekdays')} />
            )}
          </div>
          <div>
            <span className={caption}>{t('who')}</span>
            <PeoplePicker
              people={people}
              value={personIds}
              onChange={setPersonIds}
              everyone={t('whoever')}
              label={t('who')}
              testId="family-chore-people"
            />
          </div>
          {personIds.length > 1 && (
            <div>
              <Segmented<FamilyTurn>
                value={turns.includes(turn) ? turn : 'day'}
                options={turns.map((v) => ({
                  value: v,
                  label: t(once && v === 'day' ? 'turns.first' : `turns.${v}`),
                }))}
                onChange={setTurn}
                label={t('turn')}
                testId="family-turn"
              />
              <p className="mt-1.5 text-[12px] text-fg-subtle">
                {t(`turnHints.${once && turn !== 'each' ? 'first' : turn}`, {
                  names: personIds
                    .map((id) => people.find((p) => p.id === id)?.name)
                    .filter(Boolean)
                    .join(', '),
                })}
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <span className={caption}>{t(once ? 'day' : 'startsOn')}</span>
              <DateField
                value={startDay}
                onChange={setStartDay}
                aria-label={t('startsOn')}
                className="h-9 touch:h-11"
              />
            </div>
            <div>
              <span className={`${caption} flex items-center gap-1`}>
                <Star className="size-3.5 fill-[var(--c-yellow)] text-[var(--c-yellow)]" />
                {t('stars')}
              </span>
              <NumberInput
                value={stars}
                onChange={setStars}
                min={0}
                max={20}
                label={t('stars')}
                testId="family-chore-stars"
              />
            </div>
          </div>
          <div className={dialogFooter}>
            {chore && (
              <RemoveButton
                label={t('delete')}
                confirm={t('deleteConfirm')}
                onRemove={() => actions.remove('chores', chore.id, onClose)}
                testId="family-chore-remove"
              />
            )}
            <button
              type="submit"
              disabled={!valid || actions.busy}
              className={primaryButton}
              data-testid="family-chore-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RewardDialog({
  reward,
  preset,
  actions,
  onClose,
}: {
  reward: FamilyRewardDto | null;
  preset?: Preset;
  actions: FamilyActions;
  onClose: () => void;
}) {
  const t = useTranslations('family');
  const [title, setTitle] = useState(reward?.title ?? preset?.title ?? '');
  const [icon, setIcon] = useState(reward?.icon ?? preset?.icon ?? null);
  const [cost, setCost] = useState(reward?.cost ?? preset?.stars ?? 10);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(reward ? 'editReward' : 'newReward')}
        className={dialogClass}
        data-testid="family-reward-dialog"
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim() || actions.busy) return;
            actions.save(
              'rewards',
              reward?.id ?? null,
              { title: title.trim(), icon, cost },
              onClose,
            );
          }}
        >
          <div className="flex items-end gap-3">
            <IconButtonPicker ws={actions.ws} icon={icon} onChange={setIcon}>
              {icon && <Icon icon={icon} size={28} />}
            </IconButtonPicker>
            <div className="min-w-0 flex-1">
              <Field
                label={t('reward')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                autoComplete="off"
                autoFocus={!reward && !isTouchDevice()}
                className="touch:h-11 touch:text-[16px]"
                data-testid="family-reward-title"
              />
            </div>
          </div>
          <div>
            <span className={caption}>{t('cost')}</span>
            <NumberInput
              value={cost}
              onChange={setCost}
              min={1}
              max={1000}
              label={t('cost')}
              testId="family-reward-cost"
            />
          </div>
          <div className={dialogFooter}>
            {reward && (
              <RemoveButton
                label={t('delete')}
                confirm={t('deleteConfirm')}
                onRemove={() => actions.remove('rewards', reward.id, onClose)}
                testId="family-reward-remove"
              />
            )}
            <button
              type="submit"
              disabled={!title.trim() || actions.busy}
              className={primaryButton}
              data-testid="family-reward-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
