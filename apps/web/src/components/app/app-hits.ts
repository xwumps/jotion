import { ContactRound, GraduationCap, House, ListChecks } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { contactHref } from '@/lib/contacts';
import { libraryHref } from '@/lib/library';
import { matchCommands, type Command } from '@/lib/match-commands';
import { toolHref } from '@/lib/tools';
import { useContacts } from '../tools/contacts/use-contacts';
import { useGrades } from '../tools/grades/use-grades';
import { KIND_ICONS } from '../tools/library/cover';
import { useLibrary } from '../tools/library/use-library';
import { useSmartHome } from '../tools/smart-home/use-smart-home';
import { useHabits } from '../tools/use-habits';

const MAX = 5;

/** Treffer der Schnellsuche aus den persönlichen Apps; ihre Daten liegen meist schon im Browser */
export function useAppHits(ws: string, query: string, enabled: boolean): Command[] {
  const t = useTranslations('tools.items');
  const router = useRouter();
  const library = useLibrary(ws, enabled).data;
  const contacts = useContacts(ws, enabled).data;
  const subjects = useGrades(ws).query.data?.subjects;
  const habits = useHabits(ws).query.data;
  const devices = useSmartHome().data?.entities;
  if (!enabled || query.startsWith('>') || query.startsWith('#')) return [];
  const all: Command[] = [
    ...(library?.items ?? []).map((i) => ({
      id: `library-${i.id}`,
      icon: KIND_ICONS[i.kind],
      label: i.title,
      words: `${i.author ?? ''} ${i.tags.join(' ')}`,
      note: t('library.name'),
      run: () => router.push(libraryHref(ws, i.id)),
    })),
    ...(contacts ?? []).map((c) => ({
      id: `contacts-${c.id}`,
      icon: ContactRound,
      label: c.name,
      words: `${c.nickname ?? ''} ${c.groups.join(' ')}`,
      note: t('contacts.name'),
      run: () => router.push(contactHref(ws, c.id)),
    })),
    ...(subjects ?? []).map((s) => ({
      id: `grades-${s.id}`,
      icon: GraduationCap,
      label: s.name,
      note: t('grades.name'),
      run: () => router.push(`${toolHref(ws, 'grades')}?subject=${s.id}`),
    })),
    ...(habits ?? [])
      .filter((h) => !h.archived)
      .map((h) => ({
        id: `habits-${h.id}`,
        icon: ListChecks,
        label: h.name,
        note: t('habits.name'),
        run: () => router.push(toolHref(ws, 'habits')),
      })),
    ...(devices ?? []).map((e) => ({
      id: `smarthome-${e.id}`,
      icon: House,
      label: e.name,
      words: e.area ?? '',
      note: t('smarthome.name'),
      run: () => router.push(toolHref(ws, 'smarthome')),
    })),
  ];
  return matchCommands(all, query, MAX);
}
