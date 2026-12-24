import { Home } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { matchCommands } from './match-commands';

const cmd = (id: string, label: string, words = '') => ({ id, label, words, icon: Home, run() {} });
const all = [
  cmd('newPage', 'Neue Seite', 'anlegen erstellen'),
  cmd('dark', 'Dunkles Design', 'dark mode theme'),
  cmd('focus', 'Fokus-Timer', 'pomodoro konzentration'),
];
const ids = (q: string) => matchCommands(all, q).map((c) => c.id);

describe('Befehle in der Schnellsuche', () => {
  it('findet über Name und Suchwörter am Wortanfang', () => {
    expect(ids('neue se')).toEqual(['newPage']);
    expect(ids('THEME')).toEqual(['dark']);
    expect(ids('timer')).toEqual(['focus']);
    expect(ids('ode')).toEqual([]);
  });
  it('stört beim normalen Suchen nicht', () => {
    expect(ids('')).toEqual([]);
    expect(ids('d')).toEqual([]);
  });
  it('zeigt mit > alle Befehle', () => {
    expect(ids('>')).toHaveLength(3);
    expect(ids('> d')).toEqual(['dark']);
  });
});
