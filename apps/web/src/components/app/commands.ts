import {
  CalendarCheck,
  Download,
  FileUp,
  ListPlus,
  Home,
  Keyboard,
  LayoutGrid,
  LayoutTemplate,
  Moon,
  Palette,
  Presentation,
  PanelLeft,
  Printer,
  Replace,
  Settings,
  SquarePen,
  Sun,
  Trash2,
  Users,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useParams, useRouter } from 'next/navigation';
import type { Command } from '@/lib/match-commands';
import { useOpenDay } from '@/lib/journal';
import { openNewPage } from '@/lib/new-page-store';
import { openQuickCapture } from '@/lib/quick-capture-store';
import { toggleSidebar } from '@/lib/sidebar-store';
import { toolHref, TOOLS } from '@/lib/tools';
import { OPEN_FIND_EVENT } from '../editor/find-replace';
import { OPEN_SHORTCUTS_EVENT } from './shortcuts-dialog';

export interface CommandActions {
  onTrash: () => void;
  onImport: () => void;
  onTemplates: () => void;
}

/** Alle Befehle der Schnellsuche: Werkzeuge, Orte und Aktionen */
export function useCommands(ws: string, actions: CommandActions): Command[] {
  const t = useTranslations('commands');
  const tt = useTranslations('tools');
  const router = useRouter();
  const { pageId } = useParams<{ pageId?: string }>();
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  const openDay = useOpenDay(ws);
  const go = (path: string) => () => router.push(path);
  const c = (id: string, icon: LucideIcon, run: () => void, keys?: string): Command => ({
    id,
    icon,
    run,
    keys,
    label: t(`${id}.name`),
    words: t(`${id}.words`),
  });
  return [
    c('newPage', SquarePen, () => openNewPage()),
    c('today', CalendarCheck, () => void openDay()),
    c('capture', ListPlus, () => openQuickCapture(), 'Mod+Shift+Space'),
    ...(pageId
      ? [
          c('present', Presentation, go(`/present/${pageId}`), 'Mod+Alt+P'),
          c('mindmap', Waypoints, go(`/mindmap/${pageId}`)),
          c('find', Replace, () => window.dispatchEvent(new Event(OPEN_FIND_EVENT)), 'Ctrl+H'),
          c('print', Printer, go(`/print/${pageId}`), 'Mod+P'),
        ]
      : []),
    ...TOOLS.map((x) => ({
      id: `tool-${x.id}`,
      icon: x.icon,
      label: tt(`items.${x.id}.name`),
      words: tt(`items.${x.id}.words`),
      run: go(toolHref(ws, x.id)),
    })),
    c('tools', LayoutGrid, go(toolHref(ws))),
    c('home', Home, go(`/w/${ws}`)),
    c('templates', LayoutTemplate, actions.onTemplates),
    c('import', FileUp, actions.onImport),
    c('exportVault', Download, () => window.location.assign(`/api/workspaces/${ws}/export`)),
    c('trash', Trash2, actions.onTrash),
    c(
      dark ? 'light' : 'dark',
      dark ? Sun : Moon,
      () => setTheme(dark ? 'light' : 'dark'),
      'Mod+Shift+L',
    ),
    c('sidebar', PanelLeft, toggleSidebar, 'Mod+\\'),
    c('appearance', Palette, go(`/w/${ws}/settings/appearance`)),
    c('settings', Settings, go(`/w/${ws}/settings`)),
    c('members', Users, go(`/w/${ws}/settings/members`)),
    c('integrations', Settings, go(`/w/${ws}/settings/integrations`)),
    c('shortcuts', Keyboard, () => window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT)), 'Mod+/'),
  ];
}
