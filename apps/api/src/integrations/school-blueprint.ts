import { LESSON_STATUS, LESSON_STATUS_OPTIONS } from '@jotion/integrations';
import {
  callout,
  dbBlock,
  h,
  L,
  o,
  t,
  type Blueprint,
  type Lang,
  type PropBlueprint,
} from '../templates/builtin-kit';

/**
 * Bauplan für den Bereich "Schule" aus einer WebUntis-Verbindung: Fächer, Stunden und Ferien
 * kommen aus WebUntis, Hausaufgaben und Noten trägt man selbst ein, Klausuren beides.
 * Steht nicht in der Vorlagen-Galerie, sondern wird vom Schul-Assistenten angelegt.
 *
 * Werte, die der Abgleich schreibt (Status der Stunde, Sync-Status), heißen in beiden Sprachen
 * gleich, damit der Abgleich die vorhandenen Optionen trifft und keine doppelten anlegt.
 */

const same = (s: string) => t(s, s);

const syncStatus = (): PropBlueprint => ({
  ref: 'syncStatus',
  name: same('Sync-Status'),
  type: 'select',
  options: [
    { name: same('Aktiv'), color: 'green' },
    { name: same('Entfernt'), color: 'gray' },
  ],
});

const subjectRelation = (reverse: { ref: string; name: { de: string; en: string } }) =>
  ({
    ref: 'subject',
    name: t('Fach', 'Subject'),
    type: 'relation',
    config: { limit: 'one' },
    relation: { db: 'subjects', reverse },
  }) satisfies PropBlueprint;

export const SCHOOL_BLUEPRINT: Blueprint = {
  key: 'webuntis-school',
  icon: '🎒',
  title: t('Schule', 'School'),
  description: t(
    'Stundenplan, Fächer, Hausaufgaben, Klausuren und Noten mit WebUntis',
    'Timetable, subjects, homework, exams and grades with WebUntis',
  ),
  category: 'school',
  databases: [
    {
      ref: 'subjects',
      title: t('Fächer', 'Subjects'),
      titleName: t('Fach', 'Subject'),
      properties: [
        { ref: 'short', name: t('Kürzel', 'Short name'), type: 'text' },
        { ref: 'teacher', name: t('Lehrkraft', 'Teacher'), type: 'text' },
        {
          ref: 'weightedSum',
          name: t('Summe gewichtet', 'Weighted sum'),
          type: 'rollup',
          rollup: { relation: 'grades', target: 'weighted', aggregation: 'sum' },
        },
        {
          ref: 'weightSum',
          name: t('Gewichtung gesamt', 'Total weight'),
          type: 'rollup',
          rollup: { relation: 'grades', target: 'counts', aggregation: 'sum' },
        },
        {
          // Gewichteter Schnitt; ohne Noten leer (Division durch 0)
          ref: 'average',
          name: t('Notenschnitt', 'Grade average'),
          type: 'formula',
          formula: t(
            'round(prop("Summe gewichtet") / prop("Gewichtung gesamt"), 2)',
            'round(prop("Weighted sum") / prop("Total weight"), 2)',
          ),
        },
        {
          ref: 'openHomework',
          name: t('Offene Hausaufgaben', 'Open homework'),
          type: 'rollup',
          rollup: { relation: 'homework', target: 'done', aggregation: 'unchecked' },
        },
        {
          ref: 'examDates',
          name: t('Klausurtermine', 'Exam dates'),
          type: 'rollup',
          rollup: { relation: 'exams', target: 'date', aggregation: 'show_original' },
        },
        syncStatus(),
      ],
      views: [
        { name: t('Alle Fächer', 'All subjects'), type: 'table' },
        { name: t('Karten', 'Cards'), type: 'gallery' },
      ],
      rows: [],
    },
    {
      ref: 'lessons',
      title: t('Stunden', 'Lessons'),
      titleName: t('Stunde', 'Lesson'),
      properties: [
        { ref: 'date', name: t('Zeit', 'Time'), type: 'date' },
        { ref: 'period', name: t('Stunde', 'Period'), type: 'number' },
        subjectRelation({ ref: 'lessons', name: t('Stunden', 'Lessons') }),
        {
          ref: 'status',
          name: same('Status'),
          type: 'select',
          options: LESSON_STATUS_OPTIONS.map((x) => ({ name: same(x.name), color: x.color })),
        },
        { ref: 'teacher', name: t('Lehrkraft', 'Teacher'), type: 'text' },
        { ref: 'room', name: t('Raum', 'Room'), type: 'text' },
        { ref: 'originalTeacher', name: t('Statt Lehrkraft', 'Instead of teacher'), type: 'text' },
        { ref: 'originalRoom', name: t('Statt Raum', 'Instead of room'), type: 'text' },
        { ref: 'substitution', name: t('Vertretungstext', 'Substitution text'), type: 'text' },
        { ref: 'info', name: same('Info'), type: 'text' },
        syncStatus(),
      ],
      views: [
        {
          name: t('Heute und morgen', 'Today and tomorrow'),
          type: 'list',
          sorts: [{ ref: 'date', direction: 'asc' }],
          filter: [
            { ref: 'date', operator: 'is_on_or_after', value: { relative: 'today' } },
            { ref: 'date', operator: 'is_on_or_before', value: { relative: 'tomorrow' } },
          ],
        },
        { name: t('Wochenplan', 'Week plan'), type: 'calendar', date: 'date' },
        {
          name: t('Entfall und Vertretung', 'Cancellations and substitutions'),
          type: 'table',
          sorts: [{ ref: 'date', direction: 'asc' }],
          filter: [
            { ref: 'status', operator: 'is_not', value: { option: LESSON_STATUS.normal } },
            { ref: 'status', operator: 'is_not_empty' },
            { ref: 'date', operator: 'is_on_or_after', value: { relative: 'today' } },
          ],
        },
        {
          name: t('Alle Stunden', 'All lessons'),
          type: 'table',
          sorts: [{ ref: 'date', direction: 'desc' }],
        },
      ],
      rows: [],
    },
    {
      ref: 'holidays',
      title: t('Ferien', 'Holidays'),
      titleName: t('Name', 'Name'),
      properties: [{ ref: 'date', name: t('Zeitraum', 'Period'), type: 'date' }, syncStatus()],
      views: [
        {
          name: t('Kommende Ferien', 'Upcoming holidays'),
          type: 'table',
          sorts: [{ ref: 'date', direction: 'asc' }],
          filter: [{ ref: 'date', operator: 'is_on_or_after', value: { relative: 'today' } }],
        },
        { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
      ],
      rows: [],
    },
    {
      ref: 'homework',
      title: t('Hausaufgaben', 'Homework'),
      titleName: t('Aufgabe', 'Task'),
      properties: [
        subjectRelation({ ref: 'homework', name: t('Hausaufgaben', 'Homework') }),
        { ref: 'due', name: t('Fällig', 'Due'), type: 'date' },
        { ref: 'done', name: t('Erledigt', 'Done'), type: 'checkbox' },
        {
          ref: 'givenIn',
          name: t('Aufgegeben in', 'Given in'),
          type: 'relation',
          config: { limit: 'one' },
          relation: {
            db: 'lessons',
            reverse: { ref: 'homeworkGiven', name: t('Aufgegeben', 'Homework given') },
          },
        },
        {
          ref: 'dueIn',
          name: t('Fällig in', 'Due in'),
          type: 'relation',
          config: { limit: 'one' },
          relation: {
            db: 'lessons',
            reverse: { ref: 'homeworkDue', name: t('Hausaufgaben fällig', 'Homework due') },
          },
        },
      ],
      views: [
        {
          name: t('Offen', 'Open'),
          type: 'table',
          sorts: [{ ref: 'due', direction: 'asc' }],
          filter: [{ ref: 'done', operator: 'is', value: false }],
        },
        { name: t('Nach Status', 'By status'), type: 'board', groupBy: 'done' },
        { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'due' },
        {
          name: t('Alle', 'All'),
          type: 'table',
          sorts: [{ ref: 'due', direction: 'desc' }],
        },
      ],
      rows: [],
    },
    {
      ref: 'exams',
      title: t('Klausuren und Tests', 'Exams and tests'),
      titleName: t('Klausur', 'Exam'),
      properties: [
        { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
        subjectRelation({ ref: 'exams', name: t('Klausuren', 'Exams') }),
        {
          ref: 'type',
          name: t('Art', 'Type'),
          type: 'select',
          options: [o('Klausur', 'Exam', 'red'), o('Test', 'Test', 'orange')],
        },
        { ref: 'topics', name: t('Themen', 'Topics'), type: 'text' },
        syncStatus(),
      ],
      views: [
        {
          name: t('Anstehend', 'Upcoming'),
          type: 'table',
          sorts: [{ ref: 'date', direction: 'asc' }],
          filter: [{ ref: 'date', operator: 'is_on_or_after', value: { relative: 'today' } }],
        },
        { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
        {
          name: t('Alle', 'All'),
          type: 'table',
          sorts: [{ ref: 'date', direction: 'desc' }],
        },
      ],
      rows: [],
    },
    {
      ref: 'grades',
      title: t('Noten', 'Grades'),
      titleName: t('Bezeichnung', 'Name'),
      properties: [
        { ref: 'grade', name: t('Note', 'Grade'), type: 'number' },
        subjectRelation({ ref: 'grades', name: t('Noten', 'Grades') }),
        {
          ref: 'exam',
          name: t('Klausur', 'Exam'),
          type: 'relation',
          config: { limit: 'one' },
          relation: { db: 'exams', reverse: { ref: 'grades', name: t('Noten', 'Grades') } },
        },
        {
          ref: 'type',
          name: t('Art', 'Type'),
          type: 'select',
          options: [
            o('Klausur', 'Exam', 'red'),
            o('Test', 'Test', 'orange'),
            o('Mündlich', 'Oral', 'blue'),
            o('Referat', 'Presentation', 'purple'),
            o('Hausaufgabe', 'Homework', 'green'),
            o('Sonstiges', 'Other', 'gray'),
          ],
        },
        { ref: 'weight', name: t('Gewichtung', 'Weight'), type: 'number' },
        { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
        { ref: 'comment', name: t('Kommentar', 'Comment'), type: 'text' },
        {
          // Halbjahre: August bis Januar das erste, Februar bis Juli das zweite
          ref: 'half',
          name: t('Halbjahr', 'Term'),
          type: 'formula',
          formula: t(
            'if(empty(prop("Datum")), "", if(month(prop("Datum")) >= 2 and month(prop("Datum")) <= 7, "2. Halbjahr", "1. Halbjahr"))',
            'if(empty(prop("Date")), "", if(month(prop("Date")) >= 2 and month(prop("Date")) <= 7, "2nd term", "1st term"))',
          ),
        },
        {
          // Für den gewichteten Schnitt im Fach: Gewichtung leer zählt als 1
          ref: 'counts',
          name: t('Zählt', 'Counts'),
          type: 'formula',
          formula: t(
            'if(empty(prop("Note")), 0, if(empty(prop("Gewichtung")), 1, prop("Gewichtung")))',
            'if(empty(prop("Grade")), 0, if(empty(prop("Weight")), 1, prop("Weight")))',
          ),
        },
        {
          ref: 'weighted',
          name: t('Gewichtet', 'Weighted'),
          type: 'formula',
          formula: t(
            'if(empty(prop("Note")), 0, prop("Note") * if(empty(prop("Gewichtung")), 1, prop("Gewichtung")))',
            'if(empty(prop("Grade")), 0, prop("Grade") * if(empty(prop("Weight")), 1, prop("Weight")))',
          ),
        },
      ],
      views: [
        {
          name: t('Alle Noten', 'All grades'),
          type: 'table',
          sorts: [{ ref: 'date', direction: 'desc' }],
        },
        { name: t('Nach Art', 'By type'), type: 'board', groupBy: 'type' },
      ],
      rows: [],
    },
  ],
  content: (l: Lang) => [
    callout(
      '🎒',
      L(
        l,
        'Tippe oben im Stundenplan auf eine Stunde, um eine Hausaufgabe oder Klausur einzutragen. Der Plan kommt automatisch aus WebUntis; was du selbst einträgst, überschreibt der Abgleich nicht. Alle Daten stehen auch hier unten als Tabellen.',
        'Tap a lesson in the timetable above to add homework or an exam. The timetable comes from WebUntis automatically; syncing never overwrites what you enter yourself. All data is also available in the tables below.',
      ),
    ),
    h(2, L(l, 'Hausaufgaben', 'Homework')),
    dbBlock('homework'),
    h(2, L(l, 'Klausuren und Tests', 'Exams and tests')),
    dbBlock('exams'),
    h(2, L(l, 'Noten', 'Grades')),
    dbBlock('grades'),
    h(2, L(l, 'Fächer', 'Subjects')),
    dbBlock('subjects'),
    h(2, L(l, 'Alle Stunden', 'All lessons')),
    dbBlock('lessons'),
    h(2, L(l, 'Ferien', 'Holidays')),
    dbBlock('holidays'),
  ],
};
