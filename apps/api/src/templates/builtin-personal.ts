import {
  BAR,
  EURO,
  L,
  RING,
  bullets,
  callout,
  d,
  dbBlock,
  h,
  meta,
  o,
  quote,
  row,
  t,
  type Blueprint,
} from './builtin-kit';

/** Vorlagen für den Alltag: Gewohnheiten, Lesen, Finanzen, Ziele, Tagebuch, Rezepte, Sport. */

export const PERSONAL: Blueprint[] = [
  {
    key: 'habits',
    icon: '🔥',
    category: 'personal',
    title: t('Gewohnheiten-Tracker', 'Habit tracker'),
    description: t(
      'Jeden Tag Gewohnheiten abhaken; Tagesquote wird als Fortschrittsbalken berechnet',
      'Tick off habits every day; the daily score is calculated as a progress bar',
    ),
    databases: [
      {
        ref: 'days',
        title: t('Tage', 'Days'),
        titleName: t('Tag', 'Day'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          { ref: 'sport', name: t('Sport', 'Exercise'), type: 'checkbox' },
          { ref: 'read', name: t('Lesen', 'Reading'), type: 'checkbox' },
          { ref: 'water', name: t('2 l Wasser', '2 l water'), type: 'checkbox' },
          { ref: 'calm', name: t('Ohne Handy ins Bett', 'No phone in bed'), type: 'checkbox' },
          {
            ref: 'score',
            name: t('Quote', 'Score'),
            type: 'formula',
            formula: t(
              'round((if(prop("Sport"), 1, 0) + if(prop("Lesen"), 1, 0) + if(prop("2 l Wasser"), 1, 0) + if(prop("Ohne Handy ins Bett"), 1, 0)) / 4 * 100)',
              'round((if(prop("Exercise"), 1, 0) + if(prop("Reading"), 1, 0) + if(prop("2 l water"), 1, 0) + if(prop("No phone in bed"), 1, 0)) / 4 * 100)',
            ),
          },
        ],
        views: [
          {
            name: t('Verlauf', 'History'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
        ],
        rows: [
          row('Montag', 'Monday', { date: d(-2), sport: true, read: true, water: true }),
          row('Dienstag', 'Tuesday', { date: d(-1), read: true, calm: true }),
          row('Heute', 'Today', { date: d(0) }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '📆',
        L(
          l,
          'Lege jeden Tag eine Zeile an und hake ab, was du geschafft hast. Eigene Gewohnheiten? Spalte umbenennen und in der Formel anpassen.',
          'Add a row each day and tick what you did. Your own habits? Rename a column and update the formula.',
        ),
      ),
      dbBlock('days'),
      meta(l),
    ],
  },
  {
    key: 'reading-list',
    icon: '📚',
    category: 'personal',
    title: t('Leseliste', 'Reading list'),
    description: t(
      'Bücher mit Status, Bewertung, Genre und Notizen; Regal als Galerie und Board',
      'Books with status, rating, genre and notes; shelf as gallery and board',
    ),
    databases: [
      {
        ref: 'books',
        title: t('Bücher', 'Books'),
        titleName: t('Titel', 'Title'),
        properties: [
          { ref: 'author', name: t('Autor:in', 'Author'), type: 'text' },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Möchte ich lesen', 'Want to read', 'gray', 'todo'),
              o('Lese gerade', 'Reading', 'blue', 'in_progress'),
              o('Gelesen', 'Read', 'green', 'complete'),
            ],
          },
          {
            ref: 'rating',
            name: t('Bewertung', 'Rating'),
            type: 'select',
            options: [
              o('⭐⭐⭐⭐⭐', '⭐⭐⭐⭐⭐', 'green'),
              o('⭐⭐⭐⭐', '⭐⭐⭐⭐', 'blue'),
              o('⭐⭐⭐', '⭐⭐⭐', 'yellow'),
              o('⭐⭐', '⭐⭐', 'orange'),
              o('⭐', '⭐', 'red'),
            ],
          },
          {
            ref: 'genre',
            name: t('Genre', 'Genre'),
            type: 'multi_select',
            options: [
              o('Roman', 'Fiction', 'purple'),
              o('Sachbuch', 'Non-fiction', 'blue'),
              o('Krimi', 'Crime', 'red'),
              o('Fantasy', 'Fantasy', 'green'),
            ],
          },
          { ref: 'finished', name: t('Gelesen am', 'Finished'), type: 'date' },
          { ref: 'pages', name: t('Seiten', 'Pages'), type: 'number' },
        ],
        views: [
          { name: t('Regal', 'Shelf'), type: 'gallery' },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
          {
            name: t('Liste', 'List'),
            type: 'table',
            sorts: [{ ref: 'finished', direction: 'desc' }],
          },
        ],
        rows: [
          row('Ein spannender Roman', 'A gripping novel', {
            author: 'A. Beispiel',
            status: 'Lese gerade',
            genre: 'Roman',
            pages: 380,
          }),
          row('Gewohnheiten ändern', 'Changing habits', {
            author: 'S. Muster',
            status: 'Gelesen',
            rating: '⭐⭐⭐⭐',
            genre: 'Sachbuch',
            finished: d(-20),
            pages: 280,
          }),
          row('Der Fall am See', 'The case by the lake', {
            author: 'K. Probe',
            status: 'Möchte ich lesen',
            genre: 'Krimi',
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('books'), meta(l)],
  },
  {
    key: 'household-budget',
    icon: '💰',
    category: 'personal',
    title: t('Haushaltsbuch', 'Household budget'),
    description: t(
      'Einnahmen und Ausgaben nach Kategorie und Monat; Vorzeichen und Saldo werden berechnet',
      'Income and expenses by category and month; sign and balance are calculated',
    ),
    databases: [
      {
        ref: 'entries',
        title: t('Buchungen', 'Transactions'),
        titleName: t('Beschreibung', 'Description'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'kind',
            name: t('Art', 'Type'),
            type: 'select',
            options: [o('Einnahme', 'Income', 'green'), o('Ausgabe', 'Expense', 'red')],
          },
          {
            ref: 'cat',
            name: t('Kategorie', 'Category'),
            type: 'select',
            options: [
              o('Gehalt', 'Salary', 'green'),
              o('Miete', 'Rent', 'brown'),
              o('Lebensmittel', 'Groceries', 'orange'),
              o('Freizeit', 'Leisure', 'purple'),
              o('Mobilität', 'Transport', 'blue'),
              o('Sonstiges', 'Other', 'gray'),
            ],
          },
          { ref: 'amount', name: t('Betrag', 'Amount'), type: 'number', config: EURO },
          {
            ref: 'signed',
            name: t('Saldo', 'Balance'),
            type: 'formula',
            formula: t(
              'if(prop("Art") == "Ausgabe", -prop("Betrag"), prop("Betrag"))',
              'if(prop("Type") == "Expense", -prop("Amount"), prop("Amount"))',
            ),
          },
          {
            ref: 'month',
            name: t('Monat', 'Month'),
            type: 'formula',
            formula: t(
              'if(empty(prop("Datum")), "", formatDate(prop("Datum"), "YYYY-MM"))',
              'if(empty(prop("Date")), "", formatDate(prop("Date"), "YYYY-MM"))',
            ),
          },
        ],
        views: [
          {
            name: t('Alle Buchungen', 'All transactions'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
          { name: t('Nach Kategorie', 'By category'), type: 'board', groupBy: 'cat' },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
        ],
        rows: [
          row('Gehalt', 'Salary', { date: d(-14), kind: 'Einnahme', cat: 'Gehalt', amount: 2800 }),
          row('Miete', 'Rent', { date: d(-13), kind: 'Ausgabe', cat: 'Miete', amount: 950 }),
          row('Wocheneinkauf', 'Weekly groceries', {
            date: d(-2),
            kind: 'Ausgabe',
            cat: 'Lebensmittel',
            amount: 84.3,
          }),
          row('Kino', 'Cinema', { date: d(-1), kind: 'Ausgabe', cat: 'Freizeit', amount: 24 }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '📊',
        L(
          l,
          'Unter "Saldo" auf "Berechnen" und "Summe" klicken: So siehst du, was übrig bleibt. Mit einem Filter auf "Monat" pro Monat.',
          'Click "Calculate" and "Sum" below "Balance" to see what is left. Filter by "Month" for one month.',
        ),
      ),
      dbBlock('entries'),
      meta(l),
    ],
  },
  {
    key: 'goals',
    icon: '🌱',
    category: 'personal',
    title: t('Jahresziele', 'Yearly goals'),
    description: t(
      'Persönliche Ziele nach Lebensbereich mit Fortschrittsring, Frist und nächstem Schritt',
      'Personal goals by life area with progress ring, deadline and next step',
    ),
    databases: [
      {
        ref: 'goals',
        title: t('Ziele', 'Goals'),
        titleName: t('Ziel', 'Goal'),
        properties: [
          {
            ref: 'area',
            name: t('Bereich', 'Area'),
            type: 'select',
            options: [
              o('Gesundheit', 'Health', 'green'),
              o('Beruf', 'Career', 'blue'),
              o('Finanzen', 'Finance', 'yellow'),
              o('Beziehungen', 'Relationships', 'pink'),
              o('Lernen', 'Learning', 'purple'),
            ],
          },
          { ref: 'progress', name: t('Fortschritt', 'Progress'), type: 'number', config: RING },
          { ref: 'deadline', name: t('Bis', 'Deadline'), type: 'date' },
          { ref: 'next', name: t('Nächster Schritt', 'Next step'), type: 'text' },
          { ref: 'why', name: t('Warum', 'Why'), type: 'text' },
        ],
        views: [
          { name: t('Nach Bereich', 'By area'), type: 'board', groupBy: 'area' },
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'deadline', direction: 'asc' }] },
        ],
        rows: [
          row('10 km laufen', 'Run 10 km', {
            area: 'Gesundheit',
            progress: 40,
            deadline: d(120),
            next: t('Dreimal pro Woche laufen', 'Run three times a week'),
          }),
          row('Notgroschen aufbauen', 'Build an emergency fund', {
            area: 'Finanzen',
            progress: 25,
            deadline: d(300),
          }),
          row('Spanisch lernen', 'Learn Spanish', {
            area: 'Lernen',
            progress: 10,
            deadline: d(250),
            next: t('Kurs buchen', 'Book a course'),
          }),
        ],
      },
    ],
    content: (l) => [
      quote(
        L(l, 'Ein Ziel ohne Plan ist nur ein Wunsch.', 'A goal without a plan is just a wish.'),
      ),
      dbBlock('goals'),
      h(2, L(l, 'Rückblick am Monatsende', 'Monthly review')),
      bullets(
        l === 'de'
          ? ['Was habe ich geschafft?', 'Was hat mich aufgehalten?', 'Was ist der nächste Schritt?']
          : ['What did I achieve?', 'What held me back?', 'What is the next step?'],
      ),
      meta(l),
    ],
  },
  {
    key: 'journal',
    icon: '📔',
    category: 'personal',
    title: t('Tagebuch', 'Journal'),
    description: t(
      'Tägliche Einträge mit Stimmung, Dankbarkeit und Höhepunkt; Kalender und Feed',
      'Daily entries with mood, gratitude and highlight; calendar and feed',
    ),
    databases: [
      {
        ref: 'entries',
        title: t('Einträge', 'Entries'),
        titleName: t('Eintrag', 'Entry'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'mood',
            name: t('Stimmung', 'Mood'),
            type: 'select',
            options: [
              o('😄 Super', '😄 Great', 'green'),
              o('🙂 Gut', '🙂 Good', 'blue'),
              o('😐 Geht so', '😐 Meh', 'yellow'),
              o('😞 Schlecht', '😞 Bad', 'red'),
            ],
          },
          { ref: 'thanks', name: t('Dankbar für', 'Grateful for'), type: 'text' },
          { ref: 'highlight', name: t('Höhepunkt', 'Highlight'), type: 'text' },
        ],
        views: [
          { name: t('Feed', 'Feed'), type: 'feed' },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          {
            name: t('Tabelle', 'Table'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
        ],
        rows: [
          row('Ein guter Tag', 'A good day', {
            date: d(-1),
            mood: '😄 Super',
            thanks: t('Sonne und Kaffee', 'Sun and coffee'),
            highlight: t('Spaziergang am Fluss', 'Walk by the river'),
          }),
          row('Heute', 'Today', { date: d(0), mood: '🙂 Gut' }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '✍️',
        L(
          l,
          'Öffne einen Eintrag und schreib ein paar Sätze. Fragen zum Start: Was hat mich heute gefreut? Was lasse ich los?',
          'Open an entry and write a few sentences. Prompts: what made me happy today? What can I let go?',
        ),
      ),
      dbBlock('entries'),
      meta(l),
    ],
  },
  {
    key: 'recipes',
    icon: '🍝',
    category: 'personal',
    title: t('Rezeptsammlung', 'Recipe collection'),
    description: t(
      'Lieblingsrezepte mit Kategorie, Zeit, Portionen und Link; als Kochbuch-Galerie',
      'Favourite recipes with category, time, servings and link; as a cookbook gallery',
    ),
    databases: [
      {
        ref: 'recipes',
        title: t('Rezepte', 'Recipes'),
        titleName: t('Rezept', 'Recipe'),
        properties: [
          {
            ref: 'cat',
            name: t('Kategorie', 'Category'),
            type: 'select',
            options: [
              o('Frühstück', 'Breakfast', 'yellow'),
              o('Hauptgericht', 'Main', 'orange'),
              o('Salat', 'Salad', 'green'),
              o('Dessert', 'Dessert', 'pink'),
            ],
          },
          { ref: 'minutes', name: t('Minuten', 'Minutes'), type: 'number' },
          { ref: 'servings', name: t('Portionen', 'Servings'), type: 'number' },
          {
            ref: 'tags',
            name: t('Merkmale', 'Tags'),
            type: 'multi_select',
            options: [
              o('Vegetarisch', 'Vegetarian', 'green'),
              o('Schnell', 'Quick', 'blue'),
              o('Für Gäste', 'For guests', 'purple'),
            ],
          },
          { ref: 'link', name: t('Quelle', 'Source'), type: 'url' },
          { ref: 'fav', name: t('Lieblingsrezept', 'Favourite'), type: 'checkbox' },
        ],
        views: [
          { name: t('Kochbuch', 'Cookbook'), type: 'gallery' },
          { name: t('Nach Kategorie', 'By category'), type: 'board', groupBy: 'cat' },
          {
            name: t('Schnellste zuerst', 'Quickest first'),
            type: 'table',
            sorts: [{ ref: 'minutes', direction: 'asc' }],
          },
        ],
        rows: [
          row('Ofengemüse mit Feta', 'Roast vegetables with feta', {
            cat: 'Hauptgericht',
            minutes: 40,
            servings: 2,
            tags: 'Vegetarisch',
            fav: true,
          }),
          row('Overnight Oats', 'Overnight oats', {
            cat: 'Frühstück',
            minutes: 5,
            servings: 1,
            tags: 'Schnell',
          }),
          row('Tiramisu', 'Tiramisu', {
            cat: 'Dessert',
            minutes: 30,
            servings: 6,
            tags: 'Für Gäste',
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('recipes'), meta(l)],
  },
  {
    key: 'workouts',
    icon: '🏋️',
    category: 'personal',
    title: t('Trainingstagebuch', 'Workout log'),
    description: t(
      'Trainings mit Sportart, Dauer, Strecke und Anstrengung; Tempo wird berechnet',
      'Workouts with type, duration, distance and effort; pace is calculated',
    ),
    databases: [
      {
        ref: 'workouts',
        title: t('Trainings', 'Workouts'),
        titleName: t('Training', 'Workout'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'type',
            name: t('Sportart', 'Type'),
            type: 'select',
            options: [
              o('Laufen', 'Running', 'green'),
              o('Rad', 'Cycling', 'blue'),
              o('Kraft', 'Strength', 'red'),
              o('Yoga', 'Yoga', 'purple'),
            ],
          },
          { ref: 'minutes', name: t('Minuten', 'Minutes'), type: 'number' },
          { ref: 'km', name: t('Kilometer', 'Kilometres'), type: 'number' },
          {
            ref: 'effort',
            name: t('Anstrengung', 'Effort'),
            type: 'number',
            config: { ...BAR, divideBy: 10 },
          },
          {
            ref: 'pace',
            name: t('Tempo (min/km)', 'Pace (min/km)'),
            type: 'formula',
            formula: t(
              'if(prop("Kilometer") > 0, round(prop("Minuten") / prop("Kilometer") * 10) / 10, "")',
              'if(prop("Kilometres") > 0, round(prop("Minutes") / prop("Kilometres") * 10) / 10, "")',
            ),
          },
        ],
        views: [
          {
            name: t('Verlauf', 'History'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          { name: t('Nach Sportart', 'By type'), type: 'board', groupBy: 'type' },
        ],
        rows: [
          row('Morgenlauf', 'Morning run', {
            date: d(-3),
            type: 'Laufen',
            minutes: 32,
            km: 5.2,
            effort: 6,
          }),
          row('Krafttraining', 'Strength session', {
            date: d(-2),
            type: 'Kraft',
            minutes: 45,
            effort: 7,
          }),
          row('Radtour', 'Bike ride', { date: d(-1), type: 'Rad', minutes: 90, km: 31, effort: 5 }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '💪',
        L(
          l,
          'Anstrengung von 1 (locker) bis 10 (maximal). Summiere Minuten und Kilometer über "Berechnen".',
          'Effort from 1 (easy) to 10 (max). Sum minutes and kilometres via "Calculate".',
        ),
      ),
      dbBlock('workouts'),
      meta(l),
    ],
  },
  {
    key: 'watchlist',
    icon: '🎬',
    category: 'personal',
    title: t('Filme und Serien', 'Movies and shows'),
    description: t(
      'Merkliste für Filme und Serien mit Plattform, Status und Bewertung',
      'Watchlist for movies and shows with platform, status and rating',
    ),
    databases: [
      {
        ref: 'titles',
        title: t('Merkliste', 'Watchlist'),
        titleName: t('Titel', 'Title'),
        properties: [
          {
            ref: 'kind',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Film', 'Movie', 'blue'),
              o('Serie', 'Show', 'purple'),
              o('Doku', 'Documentary', 'green'),
            ],
          },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Merken', 'Want to watch', 'gray', 'todo'),
              o('Schaue gerade', 'Watching', 'blue', 'in_progress'),
              o('Gesehen', 'Watched', 'green', 'complete'),
            ],
          },
          { ref: 'where', name: t('Wo', 'Where'), type: 'text' },
          {
            ref: 'rating',
            name: t('Bewertung', 'Rating'),
            type: 'select',
            options: [
              o('👍 Gut', '👍 Good', 'green'),
              o('😐 Okay', '😐 Okay', 'yellow'),
              o('👎 Nichts', '👎 Skip', 'red'),
            ],
          },
          { ref: 'tip', name: t('Empfohlen von', 'Recommended by'), type: 'text' },
        ],
        views: [
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
          { name: t('Alle', 'All'), type: 'table' },
        ],
        rows: [
          row('Ein Klassiker', 'A classic', { kind: 'Film', status: 'Merken', tip: 'Alex' }),
          row('Neue Krimiserie', 'New crime show', { kind: 'Serie', status: 'Schaue gerade' }),
          row('Naturdoku', 'Nature documentary', {
            kind: 'Doku',
            status: 'Gesehen',
            rating: '👍 Gut',
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('titles'), meta(l)],
  },
];
