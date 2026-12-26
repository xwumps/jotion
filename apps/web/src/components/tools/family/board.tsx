'use client';

import type { ContactColor, FamilyDto, FamilyNoteDto } from '@jotion/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { isTouchDevice } from '@/lib/touch';
import { colorVars } from '../../school/use-school';
import { Dialog, DialogContent } from '../../ui/dialog';
import {
  caption,
  ColorPicker,
  dialogClass,
  dialogFooter,
  Faces,
  field,
  PeoplePicker,
  primaryButton,
  RemoveButton,
} from './parts';
import type { FamilyActions } from './use-family';

/** Zettel an der Pinnwand, leicht schräg wie am Kühlschrank */
export function NoteCard({
  note,
  data,
  onOpen,
}: {
  note: FamilyNoteDto;
  data: FamilyDto;
  onOpen?: (n: FamilyNoteDto) => void;
}) {
  const tint = colorVars(note.color);
  const person = data.people.filter((p) => p.id === note.personId);
  const tilt = (parseInt(note.id.slice(-2), 16) % 5) - 2;
  return (
    <button
      type="button"
      onClick={() => onOpen?.(note)}
      className="flex min-h-[120px] w-full flex-col rounded-md p-4 text-left shadow-[0_6px_16px_-8px_rgb(0_0_0/0.35)] transition-transform hover:!rotate-0 motion-reduce:!rotate-0"
      style={{
        background: `color-mix(in srgb, ${tint.fg} 24%, var(--bg-elevated))`,
        transform: `rotate(${tilt * 0.6}deg)`,
      }}
      data-testid="family-note"
    >
      <span className="flex-1 whitespace-pre-wrap break-words text-[1em] leading-snug">
        {note.text}
      </span>
      {person.length > 0 && (
        <span className="mt-3 self-end">
          <Faces people={person} size={22} />
        </span>
      )}
    </button>
  );
}

export function Board({
  data,
  actions,
  adding,
  onAdd,
  onClose,
}: {
  data: FamilyDto;
  actions: FamilyActions;
  adding: boolean;
  onAdd: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('family');
  const [editing, setEditing] = useState<FamilyNoteDto | null>(null);
  return (
    <div>
      {data.notes.length === 0 ? (
        <div className="flex flex-col items-center py-14 text-center">
          <span className="text-[40px]" aria-hidden>
            📌
          </span>
          <h2 className="mt-3 text-[18px] font-semibold">{t('boardEmpty')}</h2>
          <p className="mt-1 max-w-[400px] text-[14px] text-fg-muted">{t('boardEmptyText')}</p>
          <button type="button" onClick={onAdd} className={`${primaryButton} mt-5`}>
            {t('newNote')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-5 p-1 text-[15px] max-sm:grid-cols-2 max-sm:gap-3">
          {data.notes.map((n) => (
            <NoteCard key={n.id} note={n} data={data} onOpen={setEditing} />
          ))}
        </div>
      )}
      {(adding || editing) && (
        <NoteDialog
          note={editing}
          data={data}
          actions={actions}
          onClose={() => {
            setEditing(null);
            onClose();
          }}
        />
      )}
    </div>
  );
}

function NoteDialog({
  note,
  data,
  actions,
  onClose,
}: {
  note: FamilyNoteDto | null;
  data: FamilyDto;
  actions: FamilyActions;
  onClose: () => void;
}) {
  const t = useTranslations('family');
  const [text, setText] = useState(note?.text ?? '');
  const [color, setColor] = useState<ContactColor>(note?.color ?? 'yellow');
  const [personId, setPersonId] = useState(note?.personId ?? null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(note ? 'editNote' : 'newNote')}
        className={dialogClass}
        data-testid="family-note-dialog"
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || actions.busy) return;
            actions.save(
              'notes',
              note?.id ?? null,
              { text: text.trim(), color, personId },
              onClose,
            );
          }}
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            rows={4}
            autoFocus={!isTouchDevice()}
            placeholder={t('noteTextPlaceholder')}
            aria-label={t('note')}
            className={`${field} !h-auto resize-y py-2`}
            data-testid="family-note-text"
          />
          <ColorPicker value={color} onChange={setColor} />
          <div>
            <span className={caption}>{t('noteFrom')}</span>
            <PeoplePicker
              people={data.people}
              value={personId ? [personId] : []}
              onChange={(ids) => setPersonId(ids[0] ?? null)}
              everyone={t('nobody')}
              single
              label={t('noteFrom')}
              testId="family-note-person"
            />
          </div>
          <div className={dialogFooter}>
            {note && (
              <RemoveButton
                label={t('takeDown')}
                confirm={t('deleteConfirm')}
                onRemove={() => actions.remove('notes', note.id, onClose)}
                testId="family-note-remove"
              />
            )}
            <button
              type="submit"
              disabled={!text.trim() || actions.busy}
              className={primaryButton}
              data-testid="family-note-save"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
