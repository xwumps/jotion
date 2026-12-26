'use client';

import {
  NUTRITION_KEYS,
  parseRecipeText,
  RECIPE_CATEGORIES,
  type Nutrition,
  type RecipeCategory,
  type RecipeDetailDto,
} from '@jotion/shared';
import { cn } from '@jotion/ui';
import { ImagePlus, Lock, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api-client';
import { recipesHref } from '@/lib/recipes';
import { uploadImage } from '@/lib/upload';
import { Dialog, DialogContent } from '../../ui/dialog';
import { Field, inputClass } from '../../ui/field';
import { IconButton } from '../../ui/icon-button';
import { PendingIcon } from '../../ui/pending';
import { Select } from '../../ui/select';
import { Switch } from '../../ui/switch';
import { RecipeImage } from './recipe-image';
import { ghostButton, primaryButton } from './recipes-shell';
import { useRecipeActions } from './use-recipes';

/** Vorhandenes ändern, leer anlegen (mit Titel) oder erst Text einfügen */
export type RecipeTarget = { recipe: RecipeDetailDto } | { title?: string } | { paste: true };

interface Draft {
  title: string;
  description: string;
  image: string | null;
  category: RecipeCategory | '';
  tags: string;
  servings: string;
  servingsUnit: string;
  prep: string;
  total: string;
  ingredients: string;
  steps: string;
  nutrition: Nutrition;
  private: boolean;
}

const areaClass = cn(inputClass, 'h-auto resize-y py-2 leading-relaxed touch:text-[16px]');
const text = (n: number | null) => (n ? String(n) : '');
const minutes = (s: string) => (Number(s) >= 1 ? Math.min(20_160, Math.round(Number(s))) : null);
const rows = (s: string) =>
  s
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '# ').trim())
    .filter((l) => l && l !== '#');

function draftOf(r: RecipeDetailDto | null, title = ''): Draft {
  return {
    title: r?.title ?? title,
    description: r?.description ?? '',
    image: r?.image ?? null,
    category: r?.category ?? '',
    tags: r?.tags.join(', ') ?? '',
    servings: r ? text(r.servings) : '4',
    servingsUnit: r?.servingsUnit ?? '',
    prep: text(r?.prepMinutes ?? null),
    total: text(r?.totalMinutes ?? null),
    ingredients: r?.ingredients.join('\n') ?? '',
    steps: r?.steps.join('\n') ?? '',
    nutrition: r?.nutrition ?? {},
    private: r?.private ?? false,
  };
}

export function RecipeDialog({
  ws,
  target,
  onClose,
}: {
  ws: string;
  target: RecipeTarget;
  onClose: () => void;
}) {
  const t = useTranslations('recipes');
  const router = useRouter();
  const id = useId();
  const recipe = 'recipe' in target ? target.recipe : null;
  const [paste, setPaste] = useState<string | null>('paste' in target ? '' : null);
  const [d, setD] = useState(() => draftOf(recipe, 'title' in target ? target.title : ''));
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { create, update } = useRecipeActions(ws);
  const set = (patch: Partial<Draft>) => setD((old) => ({ ...old, ...patch }));
  const busy = create.isPending || update.isPending || uploading;

  const read = () => {
    const r = parseRecipeText(paste ?? '');
    set({
      title: r.title,
      servings: text(r.servings) || '4',
      servingsUnit: r.servingsUnit ?? '',
      total: text(r.minutes),
      ingredients: r.ingredients.join('\n'),
      steps: r.steps.join('\n'),
    });
    setPaste(null);
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      set({ image: (await uploadImage(ws, f)).url });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
    }
  };
  const submit = () => {
    if (!d.title.trim() || busy) return;
    const nutrition = Object.fromEntries(
      Object.entries(d.nutrition).filter(([, v]) => v?.trim()),
    ) as Nutrition;
    const values = {
      title: d.title.trim(),
      description: d.description.trim() || null,
      image: d.image,
      category: d.category || null,
      tags: d.tags.split(',').filter((x) => x.trim()),
      servings: Number(d.servings) >= 1 ? Math.min(200, Math.round(Number(d.servings))) : null,
      servingsUnit: d.servingsUnit.trim() || null,
      prepMinutes: minutes(d.prep),
      totalMinutes: minutes(d.total),
      ingredients: rows(d.ingredients),
      steps: rows(d.steps),
      nutrition: Object.keys(nutrition).length ? nutrition : null,
      ...(!recipe || recipe.mine ? { private: d.private } : {}),
    };
    if (recipe) update.mutate({ id: recipe.id, ...values }, { onSuccess: onClose });
    else
      create.mutate(values, {
        onSuccess: (r) => {
          onClose();
          router.push(recipesHref(ws, r.id));
        },
      });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t(recipe ? 'edit' : paste !== null ? 'pasteTitle' : 'newTitle')}
        description={paste !== null ? t('pasteHint') : undefined}
        className="top-[5dvh] max-h-[90dvh] max-w-[680px] overflow-y-auto"
        // Ein Tippen daneben soll keinen halben Text wegwerfen
        onInteractOutside={(e) => e.preventDefault()}
        data-testid="recipe-dialog"
      >
        {paste !== null ? (
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              if (paste.trim()) read();
            }}
          >
            <textarea
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              rows={14}
              maxLength={50_000}
              autoFocus
              aria-label={t('pasteTitle')}
              placeholder={t('pastePlaceholder')}
              className={areaClass}
              data-testid="recipe-paste"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className={ghostButton} onClick={onClose}>
                {t('cancel')}
              </button>
              <button
                type="submit"
                className={primaryButton}
                disabled={!paste.trim()}
                data-testid="recipe-paste-read"
              >
                {t('pasteRead')}
              </button>
            </div>
          </form>
        ) : (
          <form
            method="post"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="relative shrink-0 self-start max-sm:w-full">
                <button
                  type="button"
                  onClick={() => file.current?.click()}
                  className="group relative block h-[132px] w-full overflow-hidden rounded-xl border border-border sm:w-[176px]"
                  aria-label={t('imagePick')}
                >
                  <RecipeImage
                    recipe={{ title: d.title || '?', image: d.image, category: d.category || null }}
                    icon={40}
                    className="size-full"
                  />
                  <span className="absolute inset-x-2 bottom-2 flex h-8 items-center justify-center gap-1.5 rounded-lg bg-bg-elevated text-[13px] font-medium text-fg shadow-sm">
                    <PendingIcon busy={uploading} icon={ImagePlus} className="size-4" />
                    {t('imagePick')}
                  </span>
                </button>
                {d.image && (
                  <IconButton
                    className="absolute right-2 top-2 size-7 bg-bg-elevated shadow-sm"
                    aria-label={t('imageRemove')}
                    onClick={() => set({ image: null })}
                  >
                    <X />
                  </IconButton>
                )}
                <input
                  ref={file}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    void upload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  data-testid="recipe-image"
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <Field
                  label={t('title')}
                  value={d.title}
                  onChange={(e) => set({ title: e.target.value })}
                  maxLength={200}
                  required
                  autoFocus={!recipe}
                  data-testid="recipe-title-input"
                />
                <label className="block">
                  <span className="mb-1 block text-[12px] font-medium text-fg-muted">
                    {t('description')}
                  </span>
                  <textarea
                    value={d.description}
                    onChange={(e) => set({ description: e.target.value })}
                    rows={2}
                    maxLength={2000}
                    className={areaClass}
                  />
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field
                label={t('servings')}
                type="number"
                inputMode="numeric"
                min={1}
                max={200}
                value={d.servings}
                onChange={(e) => set({ servings: e.target.value })}
                data-testid="recipe-servings-input"
              />
              <Field
                label={t('servingsUnit')}
                value={d.servingsUnit}
                onChange={(e) => set({ servingsUnit: e.target.value })}
                placeholder={t('servingsUnitHint')}
                maxLength={40}
              />
              <Field
                label={t('prepMinutes')}
                type="number"
                inputMode="numeric"
                min={1}
                value={d.prep}
                onChange={(e) => set({ prep: e.target.value })}
              />
              <Field
                label={t('totalMinutes')}
                type="number"
                inputMode="numeric"
                min={1}
                value={d.total}
                onChange={(e) => set({ total: e.target.value })}
                data-testid="recipe-total-input"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-[5fr_6fr]">
              {(['ingredients', 'steps'] as const).map((k) => (
                <div key={k}>
                  <label
                    htmlFor={`${id}-${k}`}
                    className="mb-1 block text-[12px] font-medium text-fg-muted"
                  >
                    {t(k)}
                  </label>
                  <textarea
                    id={`${id}-${k}`}
                    value={d[k]}
                    onChange={(e) => set({ [k]: e.target.value })}
                    rows={10}
                    placeholder={t(`${k}Placeholder`)}
                    className={areaClass}
                    data-testid={`recipe-${k}-input`}
                  />
                </div>
              ))}
            </div>
            <p className="-mt-2 text-[12px] text-fg-subtle">{t('linesHint')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-fg-muted">
                  {t('category')}
                </span>
                <Select
                  value={d.category}
                  onChange={(e) => set({ category: e.target.value as RecipeCategory | '' })}
                  className={inputClass}
                  data-testid="recipe-category-input"
                >
                  <option value="">{t('noCategory')}</option>
                  {RECIPE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t(`categories.${c}`)}
                    </option>
                  ))}
                </Select>
              </label>
              <Field
                label={t('tags')}
                value={d.tags}
                onChange={(e) => set({ tags: e.target.value })}
                placeholder={t('tagsHint')}
                data-testid="recipe-tags-input"
              />
            </div>
            <details className="rounded-xl border border-border px-3 py-2.5 text-[14px]">
              <summary className="cursor-pointer font-medium">{t('nutrition')}</summary>
              <div className="mt-3 grid grid-cols-2 gap-3 pb-1 sm:grid-cols-4">
                {NUTRITION_KEYS.map((k) => (
                  <Field
                    key={k}
                    label={t(`nutritionKeys.${k}`)}
                    value={d.nutrition[k] ?? ''}
                    maxLength={40}
                    placeholder={k === 'calories' ? '450 kcal' : '12 g'}
                    onChange={(e) => set({ nutrition: { ...d.nutrition, [k]: e.target.value } })}
                  />
                ))}
              </div>
            </details>
            <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center gap-3 border-t border-border bg-bg-elevated px-5 py-3">
              {(!recipe || recipe.mine) && (
                <label className="flex min-w-0 flex-1 items-center gap-2 text-[14px] max-sm:basis-full">
                  <Switch
                    checked={d.private}
                    onCheckedChange={(v) => set({ private: v })}
                    data-testid="recipe-private"
                  />
                  <Lock className="size-3.5 shrink-0 text-fg-muted" aria-hidden />
                  <span className="truncate">{t('onlyMe')}</span>
                </label>
              )}
              <div className="ml-auto flex gap-2">
                <button type="button" className={ghostButton} onClick={onClose}>
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className={primaryButton}
                  disabled={!d.title.trim() || busy}
                  data-testid="recipe-save"
                >
                  {t('save')}
                </button>
              </div>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
