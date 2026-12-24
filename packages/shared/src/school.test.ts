import { describe, expect, it } from 'vitest';
import { announcesExam, isBreakLesson, isDateOnlyTitle, subjectLabel } from './school';

describe('Bereich Schule: Angaben aus WebUntis', () => {
  it('Fachname ohne Kursnummer', () => {
    expect(subjectLabel('Biologie 11.5')).toBe('Biologie');
    expect(subjectLabel('Sport 11.5 (+12b)')).toBe('Sport');
    expect(subjectLabel('Elmo - Lernzeit 11.5')).toBe('Elmo - Lernzeit');
    expect(subjectLabel('Politik,Gesellschaft,Wirtschaft 11.5')).toBe(
      'Politik, Gesellschaft, Wirtschaft',
    );
    expect(subjectLabel('Mathematik')).toBe('Mathematik');
    expect(subjectLabel('Seminar 2')).toBe('Seminar 2');
    expect(subjectLabel('11.5')).toBe('11.5');
  });
  it('Klausur im Vertretungstext', () => {
    expect(announcesExam('Klausur')).toBe(true);
    expect(announcesExam('Prüfung in Raum 3')).toBe(true);
    expect(announcesExam('Klausuraufsicht')).toBe(false);
    expect(announcesExam('selbstständiges Arbeiten')).toBe(false);
    expect(announcesExam('')).toBe(false);
  });
  it('Pausen und Ferien ohne Namen', () => {
    expect(isBreakLesson('Mittagessen')).toBe(true);
    expect(isBreakLesson('Mathematik')).toBe(false);
    expect(isDateOnlyTitle('21.12.2026-31.12.2026')).toBe(true);
    expect(isDateOnlyTitle('1. Weihnachtstag')).toBe(false);
  });
});
