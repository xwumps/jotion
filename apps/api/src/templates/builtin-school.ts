import {
  DAYS,
  L,
  STATUS,
  SUBJECTS,
  bullets,
  callout,
  d,
  dbBlock,
  h,
  lp,
  meta,
  numbered,
  o,
  p,
  rel,
  row,
  t,
  todos,
  type Blueprint,
} from './builtin-kit';

/** Vorlagen für Schule und Studium: für Schüler:innen, Studierende und Lehrkräfte. */

const CLASSES = [o('5a', '5a', 'blue'), o('7b', '7b', 'green'), o('9c', '9c', 'purple')];

export const SCHOOL: Blueprint[] = [
  {
    key: 'grades',
    icon: '🅰️',
    category: 'school',
    title: t('Notenübersicht', 'Grade tracker'),
    description: t(
      'Noten je Fach mit Gewichtung; der Durchschnitt je Fach wird automatisch berechnet',
      'Grades per subject with weighting; the average per subject is calculated automatically',
    ),
    databases: [
      {
        ref: 'subjects',
        title: t('Fächer', 'Subjects'),
        titleName: t('Fach', 'Subject'),
        properties: [
          { ref: 'teacher', name: t('Lehrkraft', 'Teacher'), type: 'text' },
          { ref: 'goal', name: t('Wunschnote', 'Target grade'), type: 'number' },
          {
            ref: 'sumw',
            name: t('Summe Gewichtung', 'Weight total'),
            type: 'rollup',
            rollup: { relation: 'grades', target: 'weight', aggregation: 'sum' },
          },
          {
            ref: 'sumwg',
            name: t('Summe gewichtet', 'Weighted total'),
            type: 'rollup',
            rollup: { relation: 'grades', target: 'weighted', aggregation: 'sum' },
          },
          {
            ref: 'avg',
            name: t('Durchschnitt', 'Average'),
            type: 'formula',
            formula: t(
              'if(prop("Summe Gewichtung") == 0, 0, round(prop("Summe gewichtet") / prop("Summe Gewichtung") * 100) / 100)',
              'if(prop("Weight total") == 0, 0, round(prop("Weighted total") / prop("Weight total") * 100) / 100)',
            ),
          },
        ],
        views: [{ name: t('Fächer', 'Subjects'), type: 'table' }],
        rows: [
          row('Mathe', 'Maths', { teacher: t('Frau Beispiel', 'Ms Example'), goal: 2 }, 'math'),
          row('Deutsch', 'German', { teacher: t('Herr Muster', 'Mr Sample'), goal: 2 }, 'ger'),
          row('Englisch', 'English', { goal: 1 }, 'eng'),
        ],
      },
      {
        ref: 'grades',
        title: t('Noten', 'Grades'),
        titleName: t('Leistung', 'Assessment'),
        properties: [
          { ref: 'grade', name: t('Note', 'Grade'), type: 'number' },
          {
            ref: 'kind',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Klassenarbeit', 'Exam', 'red'),
              o('Test', 'Quiz', 'orange'),
              o('Mündlich', 'Oral', 'blue'),
              o('Referat', 'Presentation', 'purple'),
            ],
          },
          { ref: 'weight', name: t('Gewichtung', 'Weight'), type: 'number' },
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'subject',
            name: t('Fach', 'Subject'),
            type: 'relation',
            relation: { db: 'subjects', reverse: { ref: 'grades', name: t('Noten', 'Grades') } },
          },
          {
            ref: 'weighted',
            name: t('Gewichtet', 'Weighted'),
            type: 'formula',
            formula: t('prop("Note") * prop("Gewichtung")', 'prop("Grade") * prop("Weight")'),
          },
        ],
        views: [
          {
            name: t('Alle Noten', 'All grades'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
          { name: t('Nach Art', 'By type'), type: 'board', groupBy: 'kind' },
        ],
        rows: [
          row('1. Klassenarbeit', 'First exam', {
            grade: 2,
            kind: 'Klassenarbeit',
            weight: 2,
            date: d(-30),
            subject: rel('math'),
          }),
          row('Vokabeltest', 'Vocabulary quiz', {
            grade: 1,
            kind: 'Test',
            weight: 1,
            date: d(-12),
            subject: rel('eng'),
          }),
          row('Mitarbeit', 'Participation', {
            grade: 3,
            kind: 'Mündlich',
            weight: 1,
            date: d(-5),
            subject: rel('math'),
          }),
          row('Aufsatz', 'Essay', {
            grade: 2,
            kind: 'Klassenarbeit',
            weight: 2,
            date: d(-8),
            subject: rel('ger'),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🧮',
        L(
          l,
          'Trage jede Note mit Gewichtung ein (z. B. Klassenarbeit 2, Test 1) und verknüpfe sie mit dem Fach. Der Durchschnitt erscheint beim Fach.',
          'Enter each grade with a weight (e.g. exam 2, quiz 1) and link it to the subject. The average appears on the subject.',
        ),
      ),
      h(2, L(l, 'Fächer', 'Subjects')),
      dbBlock('subjects'),
      h(2, L(l, 'Noten', 'Grades')),
      dbBlock('grades'),
      meta(l),
    ],
  },
  {
    key: 'exam-prep',
    icon: '🧠',
    category: 'school',
    title: t('Lernplan für Prüfungen', 'Exam study planner'),
    description: t(
      'Themen je Prüfung mit Lernstand und Wiederholungen; Tage bis zur Prüfung werden gezählt',
      'Topics per exam with confidence and reviews; days until the exam are counted',
    ),
    databases: [
      {
        ref: 'topics',
        title: t('Lernthemen', 'Topics'),
        titleName: t('Thema', 'Topic'),
        properties: [
          { ref: 'subject', name: t('Fach', 'Subject'), type: 'select', options: SUBJECTS },
          { ref: 'exam', name: t('Prüfung am', 'Exam date'), type: 'date' },
          {
            ref: 'level',
            name: t('Lernstand', 'Confidence'),
            type: 'select',
            options: [
              o('😟 Unsicher', '😟 Unsure', 'red'),
              o('🙂 Geht so', '🙂 Okay', 'yellow'),
              o('😎 Sitzt', '😎 Got it', 'green'),
            ],
          },
          { ref: 'reviews', name: t('Wiederholungen', 'Reviews'), type: 'number' },
          { ref: 'material', name: t('Material', 'Material'), type: 'text' },
          {
            ref: 'left',
            name: t('Noch Tage', 'Days left'),
            type: 'formula',
            formula: t(
              'if(empty(prop("Prüfung am")), "", format(dateBetween(prop("Prüfung am"), today(), "days")) + " Tage")',
              'if(empty(prop("Exam date")), "", format(dateBetween(prop("Exam date"), today(), "days")) + " days")',
            ),
          },
        ],
        views: [
          { name: t('Lernstand', 'Confidence'), type: 'board', groupBy: 'level' },
          { name: t('Prüfungen', 'Exams'), type: 'calendar', date: 'exam' },
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'exam', direction: 'asc' }] },
        ],
        rows: [
          row('Lineare Funktionen', 'Linear functions', {
            subject: 'Mathe',
            exam: d(9),
            level: '🙂 Geht so',
            reviews: 2,
            material: t('Buch S. 40 bis 55', 'Book p. 40 to 55'),
          }),
          row('Zellaufbau', 'Cell structure', {
            subject: 'Bio',
            exam: d(14),
            level: '😟 Unsicher',
            reviews: 0,
          }),
          row('Simple Past', 'Simple past', {
            subject: 'Englisch',
            exam: d(5),
            level: '😎 Sitzt',
            reviews: 4,
          }),
        ],
      },
    ],
    content: (l) => [
      dbBlock('topics'),
      h(2, L(l, 'So lernst du effektiv', 'How to study effectively')),
      bullets(
        l === 'de'
          ? [
              'Lieber jeden Tag 30 Minuten als einmal 4 Stunden.',
              'Erst selbst erklären, dann nachschauen.',
              'Unsichere Themen zuerst wiederholen.',
              'Alte Prüfungen unter echten Bedingungen üben.',
            ]
          : [
              'Better 30 minutes daily than 4 hours once.',
              'Explain it yourself first, then check.',
              'Review unsure topics first.',
              'Practise old exams under real conditions.',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'vocabulary',
    icon: '🔤',
    category: 'school',
    title: t('Vokabeltrainer', 'Vocabulary trainer'),
    description: t(
      'Vokabeln mit Übersetzung, Lektion und Lernkartei-Fach; Board zum Weiterschieben',
      'Words with translation, unit and flashcard box; board to move them along',
    ),
    databases: [
      {
        ref: 'words',
        title: t('Vokabeln', 'Vocabulary'),
        titleName: t('Wort', 'Word'),
        properties: [
          { ref: 'translation', name: t('Übersetzung', 'Translation'), type: 'text' },
          {
            ref: 'lang',
            name: t('Sprache', 'Language'),
            type: 'select',
            options: [
              o('Englisch', 'English', 'blue'),
              o('Französisch', 'French', 'purple'),
              o('Spanisch', 'Spanish', 'orange'),
              o('Latein', 'Latin', 'brown'),
            ],
          },
          {
            ref: 'unit',
            name: t('Lektion', 'Unit'),
            type: 'select',
            options: [o('Unit 1', 'Unit 1', 'gray'), o('Unit 2', 'Unit 2', 'gray')],
          },
          {
            ref: 'box',
            name: t('Fach', 'Box'),
            type: 'select',
            options: [
              o('1 Neu', '1 New', 'red'),
              o('2 Üben', '2 Practise', 'orange'),
              o('3 Fast', '3 Almost', 'yellow'),
              o('4 Gelernt', '4 Learned', 'green'),
            ],
          },
          { ref: 'example', name: t('Beispielsatz', 'Example sentence'), type: 'text' },
        ],
        views: [
          { name: t('Lernkartei', 'Flashcard boxes'), type: 'board', groupBy: 'box' },
          { name: t('Liste', 'List'), type: 'table', sorts: [{ ref: 'unit', direction: 'asc' }] },
          { name: t('Karten', 'Cards'), type: 'gallery' },
        ],
        rows: [
          row('se souvenir', 'se souvenir', {
            translation: t('sich erinnern', 'to remember'),
            lang: 'Französisch',
            unit: 'Unit 1',
            box: '2 Üben',
            example: 'Je me souviens du premier jour.',
          }),
          row('la bibliothèque', 'la bibliothèque', {
            translation: t('die Bücherei', 'the library'),
            lang: 'Französisch',
            unit: 'Unit 1',
            box: '1 Neu',
          }),
          row('aunque', 'aunque', {
            translation: t('obwohl', 'although'),
            lang: 'Spanisch',
            unit: 'Unit 2',
            box: '4 Gelernt',
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🗂️',
        L(
          l,
          'Lernkartei: Neue Wörter starten in Fach 1. Gewusst? Eine Spalte weiter. Vergessen? Zurück in Fach 1.',
          'Flashcards: new words start in box 1. Knew it? Move one column on. Forgot? Back to box 1.',
        ),
      ),
      dbBlock('words'),
      meta(l),
    ],
  },
  {
    key: 'class-trip',
    icon: '🚌',
    category: 'school',
    title: t('Klassenfahrt', 'Class trip'),
    description: t(
      'Teilnehmende mit Zahlung, Einverständnis und Notfallkontakt, dazu Programm und Packliste',
      'Participants with payment, consent and emergency contact, plus schedule and packing list',
    ),
    databases: [
      {
        ref: 'students',
        title: t('Teilnehmende', 'Participants'),
        titleName: t('Name', 'Name'),
        properties: [
          { ref: 'paid', name: t('Bezahlt', 'Paid'), type: 'checkbox' },
          { ref: 'consent', name: t('Einverständnis', 'Consent form'), type: 'checkbox' },
          {
            ref: 'room',
            name: t('Zimmer', 'Room'),
            type: 'select',
            options: [
              o('Zimmer 1', 'Room 1', 'blue'),
              o('Zimmer 2', 'Room 2', 'green'),
              o('Zimmer 3', 'Room 3', 'purple'),
            ],
          },
          { ref: 'diet', name: t('Ernährung und Allergien', 'Diet and allergies'), type: 'text' },
          { ref: 'phone', name: t('Notfallkontakt', 'Emergency contact'), type: 'phone' },
        ],
        views: [
          { name: t('Liste', 'List'), type: 'table' },
          { name: t('Zimmer', 'Rooms'), type: 'board', groupBy: 'room' },
        ],
        rows: [
          row('Alex', 'Alex', { paid: true, consent: true, room: 'Zimmer 1' }),
          row('Sam', 'Sam', {
            paid: false,
            consent: true,
            room: 'Zimmer 1',
            diet: t('vegetarisch', 'vegetarian'),
          }),
          row('Kim', 'Kim', {
            paid: true,
            consent: false,
            room: 'Zimmer 2',
            diet: t('Nussallergie', 'Nut allergy'),
          }),
        ],
      },
      {
        ref: 'program',
        title: t('Programm', 'Schedule'),
        titleName: t('Programmpunkt', 'Activity'),
        properties: [
          { ref: 'when', name: t('Wann', 'When'), type: 'date' },
          { ref: 'place', name: t('Ort', 'Place'), type: 'text' },
          { ref: 'booked', name: t('Gebucht', 'Booked'), type: 'checkbox' },
        ],
        views: [
          { name: t('Ablauf', 'Plan'), type: 'table', sorts: [{ ref: 'when', direction: 'asc' }] },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'when' },
        ],
        rows: [
          row('Anreise mit dem Bus', 'Bus journey', {
            when: d(30),
            place: t('Schulhof', 'School yard'),
            booked: true,
          }),
          row('Stadtführung', 'City tour', { when: d(31), booked: true }),
          row('Wanderung', 'Hike', { when: d(32) }),
          row('Rückfahrt', 'Return journey', { when: d(33), booked: true }),
        ],
      },
    ],
    content: (l) => [
      h(2, L(l, 'Teilnehmende', 'Participants')),
      callout(
        '✅',
        L(
          l,
          'Tipp: Unter "Bezahlt" auf "Berechnen" klicken und "Prozent abgehakt" wählen.',
          'Tip: click "Calculate" below "Paid" and choose "Percent checked".',
        ),
      ),
      dbBlock('students'),
      h(2, L(l, 'Programm', 'Schedule')),
      dbBlock('program'),
      h(2, L(l, 'Packliste', 'Packing list')),
      todos(
        l === 'de'
          ? [
              'Ausweis und Krankenkassenkarte',
              'Bettwäsche',
              'Regenjacke und feste Schuhe',
              'Medikamente',
              'Taschengeld',
            ]
          : [
              'ID and health insurance card',
              'Bed linen',
              'Rain jacket and sturdy shoes',
              'Medication',
              'Pocket money',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'class-roster',
    icon: '🏫',
    category: 'school',
    title: t('Klassenverwaltung', 'Class roster'),
    description: t(
      'Für Lehrkräfte: Schüler:innen mit Elternkontakt, Förderbedarf, Notizen und Elterngesprächen',
      'For teachers: students with parent contact, support needs, notes and parent meetings',
    ),
    databases: [
      {
        ref: 'students',
        title: t('Schüler:innen', 'Students'),
        titleName: t('Name', 'Name'),
        properties: [
          { ref: 'class', name: t('Klasse', 'Class'), type: 'select', options: CLASSES },
          { ref: 'parent', name: t('Eltern', 'Parents'), type: 'text' },
          { ref: 'email', name: t('E-Mail Eltern', 'Parent email'), type: 'email' },
          { ref: 'phone', name: t('Telefon', 'Phone'), type: 'phone' },
          {
            ref: 'support',
            name: t('Förderung', 'Support'),
            type: 'multi_select',
            options: [
              o('Lesen', 'Reading', 'blue'),
              o('Rechnen', 'Maths', 'green'),
              o('Deutsch als Zweitsprache', 'Language support', 'purple'),
              o('Begabung', 'Gifted', 'yellow'),
            ],
          },
          { ref: 'talk', name: t('Elterngespräch', 'Parent meeting'), type: 'date' },
          { ref: 'notes', name: t('Notizen', 'Notes'), type: 'text' },
        ],
        views: [
          { name: t('Nach Klasse', 'By class'), type: 'board', groupBy: 'class' },
          { name: t('Liste', 'List'), type: 'table', sorts: [{ ref: 'class', direction: 'asc' }] },
          { name: t('Elterngespräche', 'Parent meetings'), type: 'calendar', date: 'talk' },
        ],
        rows: [
          row('Alex', 'Alex', {
            class: '5a',
            parent: t('Familie Beispiel', 'Example family'),
            email: 'alex@example.com',
            support: 'Lesen',
            talk: d(6),
          }),
          row('Sam', 'Sam', { class: '5a', support: 'Begabung' }),
          row('Kim', 'Kim', {
            class: '7b',
            notes: t('Sehr engagiert in Gruppenarbeiten', 'Very engaged in group work'),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🔒',
        L(
          l,
          'Diese Seite enthält personenbezogene Daten. Lege sie privat an und teile sie nur mit Kolleg:innen, die sie brauchen.',
          'This page contains personal data. Keep it private and share it only with colleagues who need it.',
        ),
      ),
      dbBlock('students'),
      meta(l),
    ],
  },
  {
    key: 'lesson-plans',
    icon: '🧑‍🏫',
    category: 'school',
    title: t('Unterrichtsplanung', 'Lesson planning'),
    description: t(
      'Für Lehrkräfte: Stunden je Klasse mit Thema, Lernziel, Material und Vorbereitungsstand',
      'For teachers: lessons per class with topic, objective, materials and preparation status',
    ),
    databases: [
      {
        ref: 'lessons',
        title: t('Unterrichtsstunden', 'Lessons'),
        titleName: t('Thema', 'Topic'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          { ref: 'class', name: t('Klasse', 'Class'), type: 'select', options: CLASSES },
          { ref: 'subject', name: t('Fach', 'Subject'), type: 'select', options: SUBJECTS },
          {
            ref: 'status',
            name: t('Stand', 'Status'),
            type: 'status',
            options: [
              o('Geplant', 'Planned', 'gray', 'todo'),
              o('Vorbereitet', 'Prepared', 'blue', 'in_progress'),
              o('Gehalten', 'Taught', 'green', 'complete'),
            ],
          },
          { ref: 'goal', name: t('Lernziel', 'Objective'), type: 'text' },
          { ref: 'material', name: t('Material', 'Materials'), type: 'files' },
          { ref: 'homework', name: t('Hausaufgabe', 'Homework'), type: 'text' },
        ],
        views: [
          { name: t('Woche', 'Week'), type: 'calendar', date: 'date' },
          { name: t('Nach Klasse', 'By class'), type: 'board', groupBy: 'class' },
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'date', direction: 'asc' }] },
        ],
        rows: [
          row('Brüche addieren', 'Adding fractions', {
            date: d(1),
            class: '5a',
            subject: 'Mathe',
            status: 'Vorbereitet',
            goal: t(
              'Brüche mit gleichem Nenner addieren',
              'Add fractions with the same denominator',
            ),
          }),
          row('Gedichtanalyse', 'Poem analysis', {
            date: d(2),
            class: '9c',
            subject: 'Deutsch',
            status: 'Geplant',
          }),
          row('Photosynthese', 'Photosynthesis', {
            date: d(-1),
            class: '7b',
            subject: 'Bio',
            status: 'Gehalten',
            homework: t('Arbeitsblatt 3', 'Worksheet 3'),
          }),
        ],
      },
    ],
    content: (l) => [
      dbBlock('lessons'),
      h(2, L(l, 'Aufbau einer Stunde', 'Lesson structure')),
      numbered(
        l === 'de'
          ? [
              'Einstieg (5 Min.)',
              'Erarbeitung (20 Min.)',
              'Sicherung (10 Min.)',
              'Übung und Hausaufgabe (10 Min.)',
            ]
          : [
              'Warm-up (5 min)',
              'Main activity (20 min)',
              'Consolidation (10 min)',
              'Practice and homework (10 min)',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'group-project',
    icon: '👩‍👩‍👧',
    category: 'school',
    title: t('Gruppenarbeit und Referat', 'Group project'),
    description: t(
      'Aufgaben in der Gruppe verteilen, Termine im Blick, Gliederung und Quellen an einem Ort',
      'Share tasks in the group, keep deadlines in view, outline and sources in one place',
    ),
    databases: [
      {
        ref: 'tasks',
        title: t('Aufgaben', 'Tasks'),
        titleName: t('Aufgabe', 'Task'),
        properties: [
          { ref: 'status', name: t('Status', 'Status'), type: 'status', options: STATUS },
          { ref: 'who', name: t('Wer', 'Who'), type: 'person' },
          { ref: 'due', name: t('Bis', 'Due'), type: 'date' },
        ],
        views: [
          { name: t('Board', 'Board'), type: 'board', groupBy: 'status' },
          {
            name: t('Termine', 'Deadlines'),
            type: 'table',
            sorts: [{ ref: 'due', direction: 'asc' }],
          },
        ],
        rows: [
          row('Quellen sammeln', 'Collect sources', { status: 'Erledigt', due: d(-2) }),
          row('Folien erstellen', 'Create slides', { status: 'In Arbeit', due: d(4) }),
          row('Vortrag üben', 'Rehearse talk', { status: 'Offen', due: d(8) }),
        ],
      },
      {
        ref: 'sources',
        title: t('Quellen', 'Sources'),
        titleName: t('Titel', 'Title'),
        properties: [
          { ref: 'author', name: t('Autor:in', 'Author'), type: 'text' },
          { ref: 'url', name: t('Link', 'Link'), type: 'url' },
          { ref: 'used', name: t('Verwendet', 'Used'), type: 'checkbox' },
        ],
        views: [{ name: t('Quellen', 'Sources'), type: 'table' }],
        rows: [
          row('Lexikonartikel zum Thema', 'Encyclopedia article', {
            url: 'https://jotion.example.com/quelle',
            used: true,
          }),
        ],
      },
    ],
    content: (l) => [
      lp(L(l, 'Thema:', 'Topic:'), L(l, 'Hier das Thema eintragen', 'Enter the topic here')),
      lp(L(l, 'Abgabe:', 'Due:'), '@heute'),
      h(2, L(l, 'Aufgaben', 'Tasks')),
      dbBlock('tasks'),
      h(2, L(l, 'Gliederung', 'Outline')),
      numbered(
        l === 'de'
          ? ['Einleitung', 'Hauptteil', 'Fazit', 'Fragen aus dem Publikum']
          : ['Introduction', 'Main part', 'Conclusion', 'Questions from the audience'],
      ),
      h(2, L(l, 'Quellen', 'Sources')),
      dbBlock('sources'),
      meta(l),
    ],
  },
  {
    key: 'school-year',
    icon: '📅',
    category: 'school',
    title: t('Schuljahreskalender', 'School year calendar'),
    description: t(
      'Ferien, Prüfungen, Elternabende und Ausflüge in einem Kalender für das ganze Schuljahr',
      'Holidays, exams, parent evenings and trips in one calendar for the whole school year',
    ),
    databases: [
      {
        ref: 'events',
        title: t('Termine', 'Events'),
        titleName: t('Termin', 'Event'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'type',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Ferien', 'Holidays', 'green'),
              o('Prüfung', 'Exam', 'red'),
              o('Elternabend', 'Parent evening', 'purple'),
              o('Ausflug', 'Trip', 'orange'),
              o('Konferenz', 'Staff meeting', 'gray'),
            ],
          },
          { ref: 'who', name: t('Für', 'For'), type: 'select', options: CLASSES },
          { ref: 'note', name: t('Hinweis', 'Note'), type: 'text' },
        ],
        views: [
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          { name: t('Liste', 'List'), type: 'table', sorts: [{ ref: 'date', direction: 'asc' }] },
          { name: t('Nach Art', 'By type'), type: 'board', groupBy: 'type' },
        ],
        rows: [
          row('Herbstferien', 'Autumn break', { date: d(20, 33), type: 'Ferien' }),
          row('Mathearbeit', 'Maths exam', { date: d(8), type: 'Prüfung', who: '7b' }),
          row('Elternabend', 'Parent evening', {
            date: d(12),
            type: 'Elternabend',
            who: '5a',
            note: t('Raum 204, 19 Uhr', 'Room 204, 7 pm'),
          }),
          row('Museumsbesuch', 'Museum visit', { date: d(16), type: 'Ausflug', who: '9c' }),
        ],
      },
    ],
    content: (l) => [dbBlock('events'), meta(l)],
  },
  {
    key: 'thesis',
    icon: '🎓',
    category: 'school',
    title: t('Facharbeit und Abschlussarbeit', 'Thesis planner'),
    description: t(
      'Kapitel mit Ziel- und Ist-Wörtern und Fortschritt, dazu eine Literaturliste',
      'Chapters with target and actual word count and progress, plus a reading list',
    ),
    databases: [
      {
        ref: 'chapters',
        title: t('Kapitel', 'Chapters'),
        titleName: t('Kapitel', 'Chapter'),
        properties: [
          { ref: 'no', name: t('Nr.', 'No.'), type: 'number' },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Offen', 'To do', 'gray', 'todo'),
              o('Rohfassung', 'Draft', 'yellow', 'in_progress'),
              o('Überarbeitung', 'Revising', 'blue', 'in_progress'),
              o('Fertig', 'Done', 'green', 'complete'),
            ],
          },
          { ref: 'words', name: t('Wörter', 'Words'), type: 'number' },
          { ref: 'target', name: t('Ziel-Wörter', 'Target words'), type: 'number' },
          { ref: 'due', name: t('Bis', 'Due'), type: 'date' },
          {
            ref: 'progress',
            name: t('Fortschritt', 'Progress'),
            type: 'formula',
            formula: t(
              'if(prop("Ziel-Wörter") == 0, "", format(min(100, round(prop("Wörter") / prop("Ziel-Wörter") * 100))) + " %")',
              'if(prop("Target words") == 0, "", format(min(100, round(prop("Words") / prop("Target words") * 100))) + " %")',
            ),
          },
        ],
        views: [
          {
            name: t('Gliederung', 'Outline'),
            type: 'table',
            sorts: [{ ref: 'no', direction: 'asc' }],
          },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
        ],
        rows: [
          row('Einleitung', 'Introduction', {
            no: 1,
            status: 'Rohfassung',
            words: 600,
            target: 1000,
            due: d(7),
          }),
          row('Theorie', 'Background', {
            no: 2,
            status: 'Offen',
            words: 0,
            target: 3000,
            due: d(21),
          }),
          row('Methode', 'Method', { no: 3, status: 'Offen', words: 0, target: 2000, due: d(35) }),
          row('Fazit', 'Conclusion', {
            no: 4,
            status: 'Offen',
            words: 0,
            target: 1000,
            due: d(50),
          }),
        ],
      },
      {
        ref: 'literature',
        title: t('Literatur', 'Literature'),
        titleName: t('Titel', 'Title'),
        properties: [
          { ref: 'author', name: t('Autor:in', 'Author'), type: 'text' },
          { ref: 'year', name: t('Jahr', 'Year'), type: 'number' },
          {
            ref: 'kind',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Buch', 'Book', 'blue'),
              o('Artikel', 'Article', 'purple'),
              o('Website', 'Website', 'gray'),
            ],
          },
          { ref: 'url', name: t('Link', 'Link'), type: 'url' },
          { ref: 'cited', name: t('Zitiert', 'Cited'), type: 'checkbox' },
          { ref: 'notes', name: t('Kernaussagen', 'Key points'), type: 'text' },
        ],
        views: [
          {
            name: t('Literatur', 'Literature'),
            type: 'table',
            sorts: [{ ref: 'author', direction: 'asc' }],
          },
        ],
        rows: [
          row('Einführung in das Thema', 'Introduction to the topic', {
            author: 'Beispiel, A.',
            year: 2021,
            kind: 'Buch',
            cited: true,
          }),
          row('Aktuelle Studie', 'Recent study', {
            author: 'Muster, S.',
            year: 2024,
            kind: 'Artikel',
          }),
        ],
      },
    ],
    content: (l) => [
      lp(
        L(l, 'Forschungsfrage:', 'Research question:'),
        L(l, 'Was genau willst du herausfinden?', 'What exactly do you want to find out?'),
      ),
      h(2, L(l, 'Kapitel', 'Chapters')),
      dbBlock('chapters'),
      h(2, L(l, 'Literatur', 'Literature')),
      dbBlock('literature'),
      meta(l),
    ],
  },
  {
    key: 'university',
    icon: '🏛️',
    category: 'school',
    title: t('Studienplaner', 'University course planner'),
    description: t(
      'Module je Semester mit ECTS, Note und Prüfungstermin; Fortschritt im Studium auf einen Blick',
      'Modules per semester with credits, grade and exam date; study progress at a glance',
    ),
    databases: [
      {
        ref: 'modules',
        title: t('Module', 'Modules'),
        titleName: t('Modul', 'Module'),
        properties: [
          {
            ref: 'semester',
            name: t('Semester', 'Semester'),
            type: 'select',
            options: [
              o('1. Semester', 'Semester 1', 'blue'),
              o('2. Semester', 'Semester 2', 'green'),
              o('3. Semester', 'Semester 3', 'purple'),
            ],
          },
          { ref: 'ects', name: t('ECTS', 'Credits'), type: 'number' },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Geplant', 'Planned', 'gray', 'todo'),
              o('Läuft', 'Ongoing', 'blue', 'in_progress'),
              o('Bestanden', 'Passed', 'green', 'complete'),
            ],
          },
          { ref: 'grade', name: t('Note', 'Grade'), type: 'number' },
          { ref: 'exam', name: t('Prüfung', 'Exam'), type: 'date' },
          {
            ref: 'kind',
            name: t('Prüfungsform', 'Assessment'),
            type: 'select',
            options: [
              o('Klausur', 'Written exam', 'red'),
              o('Hausarbeit', 'Paper', 'orange'),
              o('Mündlich', 'Oral', 'blue'),
            ],
          },
          {
            ref: 'earned',
            name: t('Erreichte ECTS', 'Credits earned'),
            type: 'formula',
            formula: t(
              'if(prop("Status") == "Bestanden", prop("ECTS"), 0)',
              'if(prop("Status") == "Passed", prop("Credits"), 0)',
            ),
          },
        ],
        views: [
          { name: t('Nach Semester', 'By semester'), type: 'board', groupBy: 'semester' },
          { name: t('Prüfungen', 'Exams'), type: 'calendar', date: 'exam' },
          { name: t('Alle', 'All'), type: 'table' },
        ],
        rows: [
          row('Grundlagen der Informatik', 'Computer science basics', {
            semester: '1. Semester',
            ects: 6,
            status: 'Bestanden',
            grade: 1.7,
            kind: 'Klausur',
          }),
          row('Statistik', 'Statistics', {
            semester: '1. Semester',
            ects: 5,
            status: 'Bestanden',
            grade: 2.3,
            kind: 'Klausur',
          }),
          row('Wissenschaftliches Arbeiten', 'Academic writing', {
            semester: '2. Semester',
            ects: 4,
            status: 'Läuft',
            exam: d(25),
            kind: 'Hausarbeit',
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🎯',
        L(
          l,
          'Summiere "Erreichte ECTS" über "Berechnen" unter der Tabelle, um deinen Stand zu sehen.',
          'Sum "Credits earned" via "Calculate" below the table to see where you stand.',
        ),
      ),
      dbBlock('modules'),
      meta(l),
    ],
  },
  {
    key: 'weekly-school',
    icon: '🎒',
    category: 'school',
    title: t('Schulwoche', 'School week'),
    description: t(
      'Wochenplan für Schüler:innen: Termine je Tag, mitzubringende Sachen und Wochenziele',
      'Weekly plan for students: items per day, things to bring and weekly goals',
    ),
    databases: [
      {
        ref: 'week',
        title: t('Diese Woche', 'This week'),
        titleName: t('Eintrag', 'Item'),
        properties: [
          {
            ref: 'day',
            name: t('Tag', 'Day'),
            type: 'select',
            options: DAYS.map((x) => ({ name: x, color: 'default' as const })),
          },
          {
            ref: 'kind',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Mitbringen', 'Bring', 'orange'),
              o('Termin', 'Appointment', 'blue'),
              o('Lernen', 'Study', 'green'),
            ],
          },
          { ref: 'done', name: t('Erledigt', 'Done'), type: 'checkbox' },
        ],
        views: [{ name: t('Woche', 'Week'), type: 'board', groupBy: 'day' }],
        rows: [
          row('Sportsachen', 'PE kit', { day: DAYS[0]!, kind: 'Mitbringen' }),
          row('Vokabeln Unit 4', 'Vocabulary unit 4', { day: DAYS[1]!, kind: 'Lernen' }),
          row('Fußballtraining', 'Football practice', { day: DAYS[2]!, kind: 'Termin' }),
          row('Unterschrift Elternbrief', 'Signed parent letter', {
            day: DAYS[4]!,
            kind: 'Mitbringen',
            done: true,
          }),
        ],
      },
    ],
    content: (l) => [
      h(2, L(l, 'Wochenziele', 'Goals this week')),
      todos(
        l === 'de'
          ? ['Ranzen jeden Abend packen', 'Jeden Tag 15 Minuten lesen']
          : ['Pack the bag every evening', 'Read 15 minutes every day'],
      ),
      dbBlock('week'),
      p(
        L(
          l,
          'Am Freitag: Woche anschauen, Erledigtes abhaken, nächste Woche planen.',
          'On Friday: look back, tick off what is done, plan next week.',
        ),
      ),
      meta(l),
    ],
  },
];
