'use client';

import type { FamilyPersonDto } from '@jotion/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { freeColor } from '@/lib/family';
import { isTouchDevice } from '@/lib/touch';
import { useMembers } from '../../database/use-database';
import { IconPicker } from '../../page/icon-picker';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Select } from '../../ui/select';
import { ContactAvatar } from '../contacts/contact-avatar';
import {
  caption,
  ColorPicker,
  dialogClass,
  dialogFooter,
  field,
  primaryButton,
  RemoveButton,
} from './parts';
import type { FamilyActions } from './use-family';

export function PersonDialog({
  person,
  people,
  actions,
  onClose,
}: {
  person: FamilyPersonDto | null;
  people: FamilyPersonDto[];
  actions: FamilyActions;
  onClose: () => void;
}) {
  const t = useTranslations('family');
  const [name, setName] = useState(person?.name ?? '');
  const [color, setColor] = useState(person?.color ?? freeColor(people));
  const [icon, setIcon] = useState(person?.icon ?? null);
  const [userId, setUserId] = useState(person?.userId ?? '');
  const members = (useMembers(actions.ws).data ?? []).filter(
    (m) => !m.guest && !people.some((p) => p.userId === m.userId && p.id !== person?.id),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(person ? 'editPerson' : 'addPerson')}
        className={dialogClass}
        data-testid="family-person-dialog"
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || actions.busy) return;
            const body = { name: name.trim(), color, icon, userId: userId || null };
            actions.save('people', person?.id ?? null, body, onClose);
          }}
        >
          <div className="flex items-center gap-4">
            <IconPicker workspaceId={actions.ws} hasIcon={!!icon} onSelect={setIcon}>
              <button type="button" aria-label={t('picture')} className="shrink-0 rounded-full">
                <ContactAvatar contact={{ name: name || '?', color, icon }} size={64} />
              </button>
            </IconPicker>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Field
                label={t('name')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                autoComplete="off"
                autoFocus={!isTouchDevice()}
                className="touch:h-11 touch:text-[16px]"
                data-testid="family-person-name"
              />
              <ColorPicker value={color} onChange={setColor} />
            </div>
          </div>
          <div>
            <span className={caption}>{t('account')}</span>
            <Select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              aria-label={t('account')}
              className={`${field} w-full`}
              data-testid="family-person-account"
            >
              <option value="">{t('noAccount')}</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </Select>
            <p className="mt-1.5 text-[12px] text-fg-subtle">{t('accountHint')}</p>
          </div>
          <div className={dialogFooter}>
            {person && (
              <RemoveButton
                label={t('remove')}
                confirm={t('removePersonConfirm')}
                onRemove={() => actions.remove('people', person.id, onClose)}
                testId="family-person-remove"
              />
            )}
            <button
              type="submit"
              disabled={!name.trim() || actions.busy}
              className={primaryButton}
              data-testid="family-person-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
