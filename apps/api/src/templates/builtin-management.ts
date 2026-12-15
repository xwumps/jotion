import {
  EURO,
  L,
  PRIORITY,
  STATUS,
  bullets,
  callout,
  d,
  dbBlock,
  h,
  meta,
  numbered,
  o,
  rel,
  row,
  t,
  todos,
  type Blueprint,
} from './builtin-kit';

/** Vorlagen für Führung und Management: Ziele, Besprechungen, Entscheidungen, Risiken, Team. */

const QUARTERS = [
  o('Q1', 'Q1', 'blue'),
  o('Q2', 'Q2', 'green'),
  o('Q3', 'Q3', 'orange'),
  o('Q4', 'Q4', 'purple'),
];
const LEVEL = [
  o('Hoch', 'High', 'red'),
  o('Mittel', 'Medium', 'yellow'),
  o('Niedrig', 'Low', 'green'),
];

export const MANAGEMENT: Blueprint[] = [
  {
    key: 'okrs',
    icon: '🎯',
    category: 'management',
    title: t('OKRs', 'OKRs'),
    description: t(
      'Ziele und messbare Schlüsselergebnisse; der Fortschritt je Ziel wird automatisch berechnet',
      'Objectives and measurable key results; progress per objective is calculated automatically',
    ),
    databases: [
      {
        ref: 'objectives',
        title: t('Ziele', 'Objectives'),
        titleName: t('Ziel', 'Objective'),
        properties: [
          { ref: 'quarter', name: t('Quartal', 'Quarter'), type: 'select', options: QUARTERS },
          { ref: 'owner', name: t('Verantwortlich', 'Owner'), type: 'person' },
          {
            ref: 'progress',
            name: t('Fortschritt', 'Progress'),
            type: 'rollup',
            rollup: { relation: 'krs', target: 'progress', aggregation: 'average' },
          },
        ],
        views: [
          { name: t('Nach Quartal', 'By quarter'), type: 'board', groupBy: 'quarter' },
          { name: t('Alle Ziele', 'All objectives'), type: 'table' },
        ],
        rows: [
          row(
            'Kundenzufriedenheit steigern',
            'Increase customer satisfaction',
            { quarter: 'Q1' },
            'o1',
          ),
          row('Abläufe vereinfachen', 'Simplify processes', { quarter: 'Q1' }, 'o2'),
        ],
      },
      {
        ref: 'krs',
        title: t('Schlüsselergebnisse', 'Key results'),
        titleName: t('Schlüsselergebnis', 'Key result'),
        properties: [
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Nicht begonnen', 'Not started', 'gray', 'todo'),
              o('Im Plan', 'On track', 'green', 'in_progress'),
              o('Gefährdet', 'At risk', 'orange', 'in_progress'),
              o('Erreicht', 'Achieved', 'blue', 'complete'),
            ],
          },
          { ref: 'start', name: t('Startwert', 'Start value'), type: 'number' },
          { ref: 'current', name: t('Aktuell', 'Current'), type: 'number' },
          { ref: 'target', name: t('Zielwert', 'Target value'), type: 'number' },
          {
            ref: 'objective',
            name: t('Ziel', 'Objective'),
            type: 'relation',
            relation: {
              db: 'objectives',
              reverse: { ref: 'krs', name: t('Schlüsselergebnisse', 'Key results') },
            },
          },
          {
            ref: 'progress',
            name: t('Fortschritt', 'Progress'),
            type: 'formula',
            formula: t(
              'if(prop("Zielwert") == prop("Startwert"), 0, min(100, max(0, round((prop("Aktuell") - prop("Startwert")) / (prop("Zielwert") - prop("Startwert")) * 100))))',
              'if(prop("Target value") == prop("Start value"), 0, min(100, max(0, round((prop("Current") - prop("Start value")) / (prop("Target value") - prop("Start value")) * 100))))',
            ),
          },
        ],
        views: [
          { name: t('Alle', 'All'), type: 'table' },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
        ],
        rows: [
          row('NPS von 30 auf 45', 'NPS from 30 to 45', {
            status: 'Im Plan',
            start: 30,
            current: 38,
            target: 45,
            objective: rel('o1'),
          }),
          row('Antwortzeit unter 4 Stunden', 'Response time under 4 hours', {
            status: 'Gefährdet',
            start: 12,
            current: 9,
            target: 4,
            objective: rel('o1'),
          }),
          row('5 Abläufe dokumentieren', 'Document 5 processes', {
            status: 'Im Plan',
            start: 0,
            current: 2,
            target: 5,
            objective: rel('o2'),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '💡',
        L(
          l,
          'Trage bei jedem Schlüsselergebnis Start-, Ist- und Zielwert ein. Der Fortschritt des Ziels ist der Durchschnitt seiner Schlüsselergebnisse.',
          "Enter start, current and target values for each key result. An objective's progress is the average of its key results.",
        ),
      ),
      h(2, L(l, 'Ziele', 'Objectives')),
      dbBlock('objectives'),
      h(2, L(l, 'Schlüsselergebnisse', 'Key results')),
      dbBlock('krs'),
      h(2, L(l, 'Regeln für gute OKRs', 'Rules for good OKRs')),
      bullets(
        l === 'de'
          ? [
              'Höchstens 3 bis 5 Ziele je Quartal.',
              'Jedes Ziel hat 2 bis 4 messbare Ergebnisse.',
              'Wöchentlich den aktuellen Wert pflegen.',
            ]
          : [
              'At most 3 to 5 objectives per quarter.',
              'Each objective has 2 to 4 measurable results.',
              'Update the current value weekly.',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'meetings',
    icon: '🗣️',
    category: 'management',
    title: t('Besprechungsprotokolle', 'Meeting notes'),
    description: t(
      'Protokolle mit Art, Datum und Teilnehmenden; Kalender und Ablauf für gute Besprechungen',
      'Notes with type, date and attendees; calendar and a guide for good meetings',
    ),
    databases: [
      {
        ref: 'meetings',
        title: t('Besprechungen', 'Meetings'),
        titleName: t('Thema', 'Topic'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'kind',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Team', 'Team', 'blue'),
              o('Planung', 'Planning', 'purple'),
              o('Kunde', 'Customer', 'green'),
              o('Rückblick', 'Retro', 'orange'),
            ],
          },
          { ref: 'people', name: t('Teilnehmende', 'Attendees'), type: 'person' },
          { ref: 'decisions', name: t('Beschlüsse', 'Decisions'), type: 'text' },
          { ref: 'open', name: t('Offene Punkte', 'Open items'), type: 'checkbox' },
        ],
        views: [
          {
            name: t('Neueste', 'Latest'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          { name: t('Nach Art', 'By type'), type: 'board', groupBy: 'kind' },
        ],
        rows: [
          row('Wöchentliches Teamtreffen', 'Weekly team meeting', {
            date: d(-7),
            kind: 'Team',
            decisions: t('Release auf Freitag verschoben', 'Release moved to Friday'),
          }),
          row('Quartalsplanung', 'Quarterly planning', {
            date: d(-2),
            kind: 'Planung',
            open: true,
          }),
          row('Abstimmung mit Kunde', 'Customer sync', { date: d(3), kind: 'Kunde' }),
        ],
      },
    ],
    content: (l) => [
      dbBlock('meetings'),
      h(2, L(l, 'Ablauf einer Besprechung', 'Meeting outline')),
      numbered(
        l === 'de'
          ? [
              'Ziel und Tagesordnung vorab teilen',
              'Stand der offenen Punkte vom letzten Mal',
              'Themen besprechen, Beschlüsse festhalten',
              'Aufgaben mit Verantwortlichen und Termin verteilen',
            ]
          : [
              'Share goal and agenda in advance',
              'Review open items from last time',
              'Discuss topics, record decisions',
              'Assign tasks with owner and due date',
            ],
      ),
      callout(
        '📝',
        L(
          l,
          'Öffne eine Zeile, um das Protokoll als Seite zu schreiben. Hake "Offene Punkte" ab, solange etwas nachzuarbeiten ist.',
          'Open a row to write the notes as a page. Tick "Open items" while something needs follow-up.',
        ),
      ),
      meta(l),
    ],
  },
  {
    key: 'decisions',
    icon: '⚖️',
    category: 'management',
    title: t('Entscheidungslog', 'Decision log'),
    description: t(
      'Entscheidungen mit Begründung, Status und Verantwortlichen nachvollziehbar festhalten',
      'Record decisions with rationale, status and owner so they stay traceable',
    ),
    databases: [
      {
        ref: 'decisions',
        title: t('Entscheidungen', 'Decisions'),
        titleName: t('Entscheidung', 'Decision'),
        properties: [
          { ref: 'id', name: t('Nr.', 'No.'), type: 'unique_id', config: { prefix: 'E' } },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Vorgeschlagen', 'Proposed', 'gray', 'todo'),
              o('In Prüfung', 'In review', 'yellow', 'in_progress'),
              o('Entschieden', 'Decided', 'green', 'complete'),
              o('Verworfen', 'Rejected', 'red', 'complete'),
            ],
          },
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          { ref: 'owner', name: t('Verantwortlich', 'Owner'), type: 'person' },
          {
            ref: 'area',
            name: t('Bereich', 'Area'),
            type: 'select',
            options: [
              o('Produkt', 'Product', 'blue'),
              o('Technik', 'Engineering', 'purple'),
              o('Organisation', 'Organisation', 'orange'),
              o('Finanzen', 'Finance', 'green'),
            ],
          },
          { ref: 'why', name: t('Begründung', 'Rationale'), type: 'text' },
          { ref: 'alternatives', name: t('Alternativen', 'Alternatives'), type: 'text' },
        ],
        views: [
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'date', direction: 'desc' }] },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
        ],
        rows: [
          row('Wöchentlicher Release-Rhythmus', 'Weekly release cadence', {
            status: 'Entschieden',
            date: d(-14),
            area: 'Technik',
            why: t('Kleinere Änderungen, weniger Risiko', 'Smaller changes, less risk'),
          }),
          row('Neues Ticketsystem einführen', 'Introduce a new ticket system', {
            status: 'In Prüfung',
            date: d(-1),
            area: 'Organisation',
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '⚖️',
        L(
          l,
          'Jede Entscheidung bekommt eine Nummer. Halte fest, warum so entschieden wurde und welche Alternativen es gab.',
          'Every decision gets a number. Record why it was made and which alternatives existed.',
        ),
      ),
      dbBlock('decisions'),
      meta(l),
    ],
  },
  {
    key: 'risks',
    icon: '⚠️',
    category: 'management',
    title: t('Risiko-Register', 'Risk register'),
    description: t(
      'Risiken mit Wahrscheinlichkeit und Auswirkung; Risikowert und Stufe werden berechnet',
      'Risks with probability and impact; score and level are calculated',
    ),
    databases: [
      {
        ref: 'risks',
        title: t('Risiken', 'Risks'),
        titleName: t('Risiko', 'Risk'),
        properties: [
          { ref: 'prob', name: t('Wahrscheinlichkeit', 'Probability'), type: 'number' },
          { ref: 'impact', name: t('Auswirkung', 'Impact'), type: 'number' },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Erkannt', 'Identified', 'gray', 'todo'),
              o('In Behandlung', 'Mitigating', 'blue', 'in_progress'),
              o('Geschlossen', 'Closed', 'green', 'complete'),
            ],
          },
          { ref: 'owner', name: t('Verantwortlich', 'Owner'), type: 'person' },
          { ref: 'measure', name: t('Maßnahme', 'Mitigation'), type: 'text' },
          { ref: 'review', name: t('Nächste Prüfung', 'Next review'), type: 'date' },
          {
            ref: 'score',
            name: t('Risikowert', 'Score'),
            type: 'formula',
            formula: t(
              'prop("Wahrscheinlichkeit") * prop("Auswirkung")',
              'prop("Probability") * prop("Impact")',
            ),
          },
          {
            ref: 'level',
            name: t('Stufe', 'Level'),
            type: 'formula',
            formula: t(
              'ifs(prop("Wahrscheinlichkeit") * prop("Auswirkung") >= 15, "🔴 Hoch", prop("Wahrscheinlichkeit") * prop("Auswirkung") >= 8, "🟡 Mittel", "🟢 Niedrig")',
              'ifs(prop("Probability") * prop("Impact") >= 15, "🔴 High", prop("Probability") * prop("Impact") >= 8, "🟡 Medium", "🟢 Low")',
            ),
          },
        ],
        views: [
          {
            name: t('Nach Risikowert', 'By score'),
            type: 'table',
            sorts: [{ ref: 'score', direction: 'desc' }],
          },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
        ],
        rows: [
          row('Schlüsselperson fällt aus', 'Key person unavailable', {
            prob: 3,
            impact: 5,
            status: 'In Behandlung',
            measure: t('Vertretung einarbeiten', 'Train a deputy'),
            review: d(14),
          }),
          row('Lieferverzug beim Partner', 'Supplier delay', {
            prob: 4,
            impact: 3,
            status: 'Erkannt',
            review: d(7),
          }),
          row('Budget überschritten', 'Budget overrun', { prob: 2, impact: 3, status: 'Erkannt' }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '📏',
        L(
          l,
          'Bewerte Wahrscheinlichkeit und Auswirkung jeweils von 1 (gering) bis 5 (sehr hoch). Ab 15 Punkten ist das Risiko hoch.',
          'Rate probability and impact from 1 (low) to 5 (very high). From 15 points the risk is high.',
        ),
      ),
      dbBlock('risks'),
      meta(l),
    ],
  },
  {
    key: 'one-on-ones',
    icon: '🤝',
    category: 'management',
    title: t('Mitarbeitergespräche (1:1)', 'One-on-ones'),
    description: t(
      'Regelmäßige Einzelgespräche mit Stimmung, Themen und nächsten Schritten',
      'Regular one-on-ones with mood, topics and next steps',
    ),
    databases: [
      {
        ref: 'talks',
        title: t('Gespräche', 'Conversations'),
        titleName: t('Gespräch', 'Conversation'),
        properties: [
          { ref: 'person', name: t('Mitarbeiter:in', 'Team member'), type: 'person' },
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'mood',
            name: t('Stimmung', 'Mood'),
            type: 'select',
            options: [
              o('😀 Gut', '😀 Good', 'green'),
              o('😐 Okay', '😐 Okay', 'yellow'),
              o('😟 Schwierig', '😟 Difficult', 'red'),
            ],
          },
          {
            ref: 'topics',
            name: t('Themen', 'Topics'),
            type: 'multi_select',
            options: [
              o('Ziele', 'Goals', 'blue'),
              o('Feedback', 'Feedback', 'purple'),
              o('Entwicklung', 'Growth', 'green'),
              o('Arbeitslast', 'Workload', 'orange'),
            ],
          },
          { ref: 'next', name: t('Nächste Schritte', 'Next steps'), type: 'text' },
        ],
        views: [
          {
            name: t('Neueste', 'Latest'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
        ],
        rows: [
          row('1:1 Alex', '1:1 Alex', {
            date: d(-14),
            mood: '😀 Gut',
            topics: 'Ziele',
            next: t('Weiterbildung recherchieren', 'Research training'),
          }),
          row('1:1 Alex', '1:1 Alex', { date: d(0), mood: '😐 Okay', topics: 'Arbeitslast' }),
        ],
      },
    ],
    content: (l) => [
      dbBlock('talks'),
      h(2, L(l, 'Gute Fragen für das Gespräch', 'Good questions to ask')),
      bullets(
        l === 'de'
          ? [
              'Was lief seit dem letzten Gespräch gut?',
              'Wo hängst du gerade fest?',
              'Was brauchst du von mir?',
              'Woran möchtest du wachsen?',
            ]
          : [
              'What went well since we last talked?',
              'Where are you stuck right now?',
              'What do you need from me?',
              'Where do you want to grow?',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'team-directory',
    icon: '👥',
    category: 'management',
    title: t('Team-Verzeichnis', 'Team directory'),
    description: t(
      'Wer macht was: Rolle, Team, Kontakt, Standort und Eintrittsdatum',
      'Who does what: role, team, contact, location and start date',
    ),
    databases: [
      {
        ref: 'people',
        title: t('Team', 'Team'),
        titleName: t('Name', 'Name'),
        properties: [
          { ref: 'role', name: t('Rolle', 'Role'), type: 'text' },
          {
            ref: 'team',
            name: t('Team', 'Team'),
            type: 'select',
            options: [
              o('Leitung', 'Leadership', 'purple'),
              o('Vertrieb', 'Sales', 'green'),
              o('Technik', 'Engineering', 'blue'),
              o('Verwaltung', 'Operations', 'orange'),
            ],
          },
          { ref: 'email', name: t('E-Mail', 'Email'), type: 'email' },
          { ref: 'phone', name: t('Telefon', 'Phone'), type: 'phone' },
          {
            ref: 'location',
            name: t('Standort', 'Location'),
            type: 'select',
            options: [o('Büro', 'Office', 'blue'), o('Remote', 'Remote', 'gray')],
          },
          { ref: 'since', name: t('Dabei seit', 'Joined'), type: 'date' },
        ],
        views: [
          { name: t('Nach Team', 'By team'), type: 'board', groupBy: 'team' },
          { name: t('Liste', 'List'), type: 'table' },
          { name: t('Karten', 'Cards'), type: 'gallery' },
        ],
        rows: [
          row('Alex Beispiel', 'Alex Example', {
            role: t('Teamleitung', 'Team lead'),
            team: 'Leitung',
            email: 'alex@example.com',
            location: 'Büro',
            since: d(-700),
          }),
          row('Sam Muster', 'Sam Sample', {
            role: t('Entwicklung', 'Developer'),
            team: 'Technik',
            email: 'sam@example.com',
            location: 'Remote',
            since: d(-120),
          }),
          row('Kim Probe', 'Kim Test', {
            role: t('Vertrieb', 'Account manager'),
            team: 'Vertrieb',
            email: 'kim@example.com',
            location: 'Büro',
            since: d(-30),
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('people'), meta(l)],
  },
  {
    key: 'kpis',
    icon: '📈',
    category: 'management',
    title: t('Kennzahlen (KPIs)', 'KPI tracker'),
    description: t(
      'Kennzahlen mit Ziel- und Istwert; Zielerreichung in Prozent und Ampel werden berechnet',
      'Metrics with target and actual; attainment in percent and a traffic light are calculated',
    ),
    databases: [
      {
        ref: 'kpis',
        title: t('Kennzahlen', 'Metrics'),
        titleName: t('Kennzahl', 'Metric'),
        properties: [
          {
            ref: 'area',
            name: t('Bereich', 'Area'),
            type: 'select',
            options: [
              o('Umsatz', 'Revenue', 'green'),
              o('Kunden', 'Customers', 'blue'),
              o('Team', 'Team', 'purple'),
              o('Qualität', 'Quality', 'orange'),
            ],
          },
          {
            ref: 'period',
            name: t('Zeitraum', 'Period'),
            type: 'select',
            options: [
              o('Monat', 'Month', 'gray'),
              o('Quartal', 'Quarter', 'blue'),
              o('Jahr', 'Year', 'purple'),
            ],
          },
          { ref: 'target', name: t('Ziel', 'Target'), type: 'number' },
          { ref: 'actual', name: t('Ist', 'Actual'), type: 'number' },
          { ref: 'owner', name: t('Verantwortlich', 'Owner'), type: 'person' },
          {
            ref: 'pct',
            name: t('Erreicht %', 'Attained %'),
            type: 'formula',
            formula: t(
              'if(prop("Ziel") == 0, 0, round(prop("Ist") / prop("Ziel") * 100))',
              'if(prop("Target") == 0, 0, round(prop("Actual") / prop("Target") * 100))',
            ),
          },
          {
            ref: 'light',
            name: t('Ampel', 'Signal'),
            type: 'formula',
            formula: t(
              'ifs(prop("Ziel") == 0, "⚪", prop("Ist") / prop("Ziel") >= 1, "🟢", prop("Ist") / prop("Ziel") >= 0.8, "🟡", "🔴")',
              'ifs(prop("Target") == 0, "⚪", prop("Actual") / prop("Target") >= 1, "🟢", prop("Actual") / prop("Target") >= 0.8, "🟡", "🔴")',
            ),
          },
        ],
        views: [
          { name: t('Übersicht', 'Overview'), type: 'table' },
          { name: t('Nach Bereich', 'By area'), type: 'board', groupBy: 'area' },
        ],
        rows: [
          row('Neukunden', 'New customers', {
            area: 'Kunden',
            period: 'Monat',
            target: 20,
            actual: 23,
          }),
          row('Umsatz in Tsd. €', 'Revenue in k€', {
            area: 'Umsatz',
            period: 'Quartal',
            target: 250,
            actual: 210,
          }),
          row('Offene Fehler', 'Open bugs', {
            area: 'Qualität',
            period: 'Monat',
            target: 10,
            actual: 6,
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🚦',
        L(
          l,
          '🟢 Ziel erreicht, 🟡 ab 80 %, 🔴 darunter. Pflege den Istwert regelmäßig.',
          '🟢 target reached, 🟡 from 80 %, 🔴 below. Update the actual value regularly.',
        ),
      ),
      dbBlock('kpis'),
      meta(l),
    ],
  },
  {
    key: 'budget',
    icon: '💶',
    category: 'management',
    title: t('Projektbudget', 'Project budget'),
    description: t(
      'Budgetpositionen mit Plan- und Istkosten; Abweichung und Ampel werden berechnet',
      'Budget items with planned and actual cost; variance and signal are calculated',
    ),
    databases: [
      {
        ref: 'items',
        title: t('Budget', 'Budget'),
        titleName: t('Position', 'Item'),
        properties: [
          {
            ref: 'cat',
            name: t('Kategorie', 'Category'),
            type: 'select',
            options: [
              o('Personal', 'Staff', 'blue'),
              o('Material', 'Materials', 'orange'),
              o('Dienstleister', 'Services', 'purple'),
              o('Reisen', 'Travel', 'green'),
              o('Sonstiges', 'Other', 'gray'),
            ],
          },
          { ref: 'plan', name: t('Plan', 'Planned'), type: 'number', config: EURO },
          { ref: 'actual', name: t('Ist', 'Actual'), type: 'number', config: EURO },
          { ref: 'paid', name: t('Bezahlt', 'Paid'), type: 'checkbox' },
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'diff',
            name: t('Abweichung', 'Variance'),
            type: 'formula',
            formula: t('prop("Plan") - prop("Ist")', 'prop("Planned") - prop("Actual")'),
          },
          {
            ref: 'signal',
            name: t('Ampel', 'Signal'),
            type: 'formula',
            formula: t(
              'if(prop("Ist") > prop("Plan"), "🔴 Über Plan", "🟢 Im Plan")',
              'if(prop("Actual") > prop("Planned"), "🔴 Over budget", "🟢 On budget")',
            ),
          },
        ],
        views: [
          { name: t('Alle Positionen', 'All items'), type: 'table' },
          { name: t('Nach Kategorie', 'By category'), type: 'board', groupBy: 'cat' },
        ],
        rows: [
          row('Freelancer Design', 'Freelance design', {
            cat: 'Dienstleister',
            plan: 4000,
            actual: 4500,
            paid: true,
            date: d(-20),
          }),
          row('Laptops', 'Laptops', {
            cat: 'Material',
            plan: 3000,
            actual: 2800,
            paid: true,
            date: d(-10),
          }),
          row('Workshop-Reise', 'Workshop trip', {
            cat: 'Reisen',
            plan: 1200,
            actual: 0,
            date: d(30),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🧮',
        L(
          l,
          'Tipp: In der Tabelle unter einer Spalte auf "Berechnen" klicken und "Summe" wählen, um Plan und Ist zu summieren.',
          'Tip: click "Calculate" below a column in the table and choose "Sum" to total planned and actual.',
        ),
      ),
      dbBlock('items'),
      meta(l),
    ],
  },
  {
    key: 'retro',
    icon: '🔁',
    category: 'management',
    title: t('Retrospektive', 'Retrospective'),
    description: t(
      'Rückblick im Team: Was lief gut, was verbessern, welche Maßnahmen; mit Stimmen',
      'Team retro: what went well, what to improve, which actions; with votes',
    ),
    databases: [
      {
        ref: 'cards',
        title: t('Retro-Karten', 'Retro cards'),
        titleName: t('Punkt', 'Item'),
        properties: [
          {
            ref: 'col',
            name: t('Spalte', 'Column'),
            type: 'select',
            options: [
              o('👍 Lief gut', '👍 Went well', 'green'),
              o('🔧 Verbessern', '🔧 Improve', 'orange'),
              o('💡 Ideen', '💡 Ideas', 'yellow'),
              o('✅ Maßnahmen', '✅ Actions', 'blue'),
            ],
          },
          { ref: 'votes', name: t('Stimmen', 'Votes'), type: 'number' },
          {
            ref: 'round',
            name: t('Runde', 'Round'),
            type: 'select',
            options: [o('Sprint 1', 'Sprint 1', 'gray'), o('Sprint 2', 'Sprint 2', 'gray')],
          },
          { ref: 'owner', name: t('Verantwortlich', 'Owner'), type: 'person' },
        ],
        views: [
          {
            name: t('Board', 'Board'),
            type: 'board',
            groupBy: 'col',
            sorts: [{ ref: 'votes', direction: 'desc' }],
          },
          { name: t('Tabelle', 'Table'), type: 'table' },
        ],
        rows: [
          row('Gute Zusammenarbeit mit Design', 'Great collaboration with design', {
            col: '👍 Lief gut',
            votes: 3,
            round: 'Sprint 1',
          }),
          row('Zu viele Unterbrechungen', 'Too many interruptions', {
            col: '🔧 Verbessern',
            votes: 5,
            round: 'Sprint 1',
          }),
          row('Feste Fokuszeit am Vormittag', 'Fixed focus time in the morning', {
            col: '✅ Maßnahmen',
            votes: 4,
            round: 'Sprint 1',
          }),
        ],
      },
    ],
    content: (l) => [
      numbered(
        l === 'de'
          ? [
              '5 Minuten still Karten schreiben',
              'Karten vorstellen und gruppieren',
              'Mit Stimmen die wichtigsten Punkte wählen',
              'Maßnahmen mit Verantwortlichen festlegen',
            ]
          : [
              'Write cards silently for 5 minutes',
              'Present and group cards',
              'Vote on the most important items',
              'Agree on actions with owners',
            ],
      ),
      dbBlock('cards'),
      meta(l),
    ],
  },
  {
    key: 'status-reports',
    icon: '📊',
    category: 'management',
    title: t('Statusberichte', 'Status reports'),
    description: t(
      'Wöchentliche Berichte mit Ampel, Highlights, Hindernissen und nächsten Schritten',
      'Weekly reports with status, highlights, blockers and next steps',
    ),
    databases: [
      {
        ref: 'reports',
        title: t('Berichte', 'Reports'),
        titleName: t('Bericht', 'Report'),
        properties: [
          { ref: 'week', name: t('Woche', 'Week'), type: 'date' },
          {
            ref: 'state',
            name: t('Lage', 'Status'),
            type: 'select',
            options: [
              o('🟢 Im Plan', '🟢 On track', 'green'),
              o('🟡 Gefährdet', '🟡 At risk', 'yellow'),
              o('🔴 Kritisch', '🔴 Off track', 'red'),
            ],
          },
          { ref: 'highlights', name: t('Highlights', 'Highlights'), type: 'text' },
          { ref: 'blockers', name: t('Hindernisse', 'Blockers'), type: 'text' },
          { ref: 'next', name: t('Nächste Schritte', 'Next steps'), type: 'text' },
          { ref: 'author', name: t('Verfasst von', 'Author'), type: 'created_by' },
        ],
        views: [
          {
            name: t('Verlauf', 'History'),
            type: 'table',
            sorts: [{ ref: 'week', direction: 'desc' }],
          },
          { name: t('Feed', 'Feed'), type: 'feed' },
        ],
        rows: [
          row('Woche 1', 'Week 1', {
            week: d(-7),
            state: '🟢 Im Plan',
            highlights: t('Konzept abgenommen', 'Concept approved'),
          }),
          row('Woche 2', 'Week 2', {
            week: d(0),
            state: '🟡 Gefährdet',
            blockers: t('Zugang zum Testsystem fehlt', 'No access to test system yet'),
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('reports'), meta(l)],
  },
  {
    key: 'recruiting',
    icon: '🧲',
    category: 'management',
    title: t('Recruiting-Pipeline', 'Hiring pipeline'),
    description: t(
      'Bewerbende je Stelle durch die Phasen ziehen, mit Bewertung, Quelle und Gesprächsterminen',
      'Move candidates through stages per role, with rating, source and interview dates',
    ),
    databases: [
      {
        ref: 'candidates',
        title: t('Bewerbende', 'Candidates'),
        titleName: t('Name', 'Name'),
        properties: [
          {
            ref: 'stage',
            name: t('Phase', 'Stage'),
            type: 'status',
            options: [
              o('Eingegangen', 'Applied', 'gray', 'todo'),
              o('Telefonat', 'Phone screen', 'blue', 'in_progress'),
              o('Gespräch', 'Interview', 'purple', 'in_progress'),
              o('Angebot', 'Offer', 'yellow', 'in_progress'),
              o('Eingestellt', 'Hired', 'green', 'complete'),
              o('Abgesagt', 'Rejected', 'red', 'complete'),
            ],
          },
          {
            ref: 'role',
            name: t('Stelle', 'Role'),
            type: 'select',
            options: [
              o('Entwicklung', 'Developer', 'blue'),
              o('Vertrieb', 'Sales', 'green'),
              o('Assistenz', 'Assistant', 'orange'),
            ],
          },
          {
            ref: 'rating',
            name: t('Bewertung', 'Rating'),
            type: 'select',
            options: [
              o('⭐⭐⭐', '⭐⭐⭐', 'green'),
              o('⭐⭐', '⭐⭐', 'yellow'),
              o('⭐', '⭐', 'gray'),
            ],
          },
          {
            ref: 'source',
            name: t('Quelle', 'Source'),
            type: 'select',
            options: [
              o('Jobbörse', 'Job board', 'blue'),
              o('Empfehlung', 'Referral', 'green'),
              o('Website', 'Website', 'purple'),
            ],
          },
          { ref: 'interview', name: t('Gesprächstermin', 'Interview date'), type: 'date' },
          { ref: 'email', name: t('E-Mail', 'Email'), type: 'email' },
          { ref: 'cv', name: t('Unterlagen', 'Documents'), type: 'files' },
        ],
        views: [
          { name: t('Pipeline', 'Pipeline'), type: 'board', groupBy: 'stage' },
          {
            name: t('Nach Stelle', 'By role'),
            type: 'table',
            sorts: [{ ref: 'role', direction: 'asc' }],
          },
          { name: t('Termine', 'Interviews'), type: 'calendar', date: 'interview' },
        ],
        rows: [
          row('Alex Beispiel', 'Alex Example', {
            stage: 'Gespräch',
            role: 'Entwicklung',
            rating: '⭐⭐⭐',
            source: 'Empfehlung',
            interview: d(2),
            email: 'alex@example.com',
          }),
          row('Sam Muster', 'Sam Sample', {
            stage: 'Eingegangen',
            role: 'Vertrieb',
            source: 'Jobbörse',
          }),
          row('Kim Probe', 'Kim Test', {
            stage: 'Telefonat',
            role: 'Assistenz',
            rating: '⭐⭐',
            source: 'Website',
            interview: d(1),
          }),
        ],
      },
    ],
    content: (l) => [
      dbBlock('candidates'),
      h(2, L(l, 'Gesprächsleitfaden', 'Interview guide')),
      todos(
        l === 'de'
          ? [
              'Begrüßung und Vorstellung des Teams',
              'Fragen zur Erfahrung',
              'Fachliche Aufgabe',
              'Fragen der Bewerberin oder des Bewerbers',
              'Nächste Schritte erklären',
            ]
          : [
              'Welcome and introduce the team',
              'Questions about experience',
              'Practical task',
              'Candidate questions',
              'Explain next steps',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'stakeholders',
    icon: '🧭',
    category: 'management',
    title: t('Stakeholder-Analyse', 'Stakeholder map'),
    description: t(
      'Beteiligte nach Einfluss und Interesse einordnen; die passende Strategie wird vorgeschlagen',
      'Rate stakeholders by influence and interest; the matching strategy is suggested',
    ),
    databases: [
      {
        ref: 'stakeholders',
        title: t('Stakeholder', 'Stakeholders'),
        titleName: t('Name', 'Name'),
        properties: [
          { ref: 'influence', name: t('Einfluss', 'Influence'), type: 'select', options: LEVEL },
          { ref: 'interest', name: t('Interesse', 'Interest'), type: 'select', options: LEVEL },
          {
            ref: 'attitude',
            name: t('Haltung', 'Attitude'),
            type: 'select',
            options: [
              o('Unterstützend', 'Supportive', 'green'),
              o('Neutral', 'Neutral', 'gray'),
              o('Kritisch', 'Critical', 'red'),
            ],
          },
          { ref: 'contact', name: t('Ansprechperson', 'Contact'), type: 'person' },
          {
            ref: 'strategy',
            name: t('Strategie', 'Strategy'),
            type: 'formula',
            formula: t(
              'ifs(prop("Einfluss") == "Hoch" and prop("Interesse") == "Hoch", "Eng einbinden", prop("Einfluss") == "Hoch", "Zufrieden halten", prop("Interesse") == "Hoch", "Informiert halten", "Beobachten")',
              'ifs(prop("Influence") == "High" and prop("Interest") == "High", "Manage closely", prop("Influence") == "High", "Keep satisfied", prop("Interest") == "High", "Keep informed", "Monitor")',
            ),
          },
        ],
        views: [
          { name: t('Nach Einfluss', 'By influence'), type: 'board', groupBy: 'influence' },
          { name: t('Tabelle', 'Table'), type: 'table' },
        ],
        rows: [
          row('Geschäftsführung', 'Management board', {
            influence: 'Hoch',
            interest: 'Hoch',
            attitude: 'Unterstützend',
          }),
          row('Betriebsrat', 'Works council', {
            influence: 'Hoch',
            interest: 'Mittel',
            attitude: 'Neutral',
          }),
          row('Endnutzer', 'End users', {
            influence: 'Niedrig',
            interest: 'Hoch',
            attitude: 'Kritisch',
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('stakeholders'), meta(l)],
  },
  {
    key: 'project-hub',
    icon: '🏗️',
    category: 'management',
    title: t('Projekte und Aufgaben', 'Projects and tasks'),
    description: t(
      'Projekte mit verknüpften Aufgaben; der Fortschritt je Projekt wird aus erledigten Aufgaben berechnet',
      'Projects with linked tasks; progress per project is calculated from completed tasks',
    ),
    databases: [
      {
        ref: 'projects',
        title: t('Projekte', 'Projects'),
        titleName: t('Projekt', 'Project'),
        properties: [
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Geplant', 'Planned', 'gray', 'todo'),
              o('Aktiv', 'Active', 'blue', 'in_progress'),
              o('Pausiert', 'Paused', 'yellow', 'in_progress'),
              o('Abgeschlossen', 'Completed', 'green', 'complete'),
            ],
          },
          { ref: 'lead', name: t('Leitung', 'Lead'), type: 'person' },
          { ref: 'when', name: t('Zeitraum', 'Timeframe'), type: 'date' },
          { ref: 'prio', name: t('Priorität', 'Priority'), type: 'select', options: PRIORITY },
          {
            ref: 'progress',
            name: t('Fortschritt', 'Progress'),
            type: 'rollup',
            rollup: { relation: 'tasks', target: 'done', aggregation: 'percent_checked' },
          },
        ],
        views: [
          { name: t('Zeitleiste', 'Timeline'), type: 'timeline', date: 'when' },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
          { name: t('Alle', 'All'), type: 'table' },
        ],
        rows: [
          row(
            'Neue Website',
            'New website',
            { status: 'Aktiv', when: d(-10, 20), prio: 'Hoch' },
            'web',
          ),
          row(
            'Büroumzug',
            'Office move',
            { status: 'Geplant', when: d(30, 45), prio: 'Mittel' },
            'move',
          ),
        ],
      },
      {
        ref: 'tasks',
        title: t('Aufgaben', 'Tasks'),
        titleName: t('Aufgabe', 'Task'),
        properties: [
          { ref: 'status', name: t('Status', 'Status'), type: 'status', options: STATUS },
          { ref: 'due', name: t('Fällig', 'Due'), type: 'date' },
          { ref: 'assignee', name: t('Zuständig', 'Assignee'), type: 'person' },
          { ref: 'done', name: t('Erledigt', 'Done'), type: 'checkbox' },
          {
            ref: 'project',
            name: t('Projekt', 'Project'),
            type: 'relation',
            relation: { db: 'projects', reverse: { ref: 'tasks', name: t('Aufgaben', 'Tasks') } },
          },
        ],
        views: [
          { name: t('Board', 'Board'), type: 'board', groupBy: 'status' },
          {
            name: t('Nach Fälligkeit', 'By due date'),
            type: 'table',
            sorts: [{ ref: 'due', direction: 'asc' }],
          },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'due' },
        ],
        rows: [
          row('Texte schreiben', 'Write copy', {
            status: 'Erledigt',
            done: true,
            due: d(-3),
            project: rel('web'),
          }),
          row('Design abstimmen', 'Agree on design', {
            status: 'In Arbeit',
            due: d(4),
            project: rel('web'),
          }),
          row('Seite veröffentlichen', 'Publish site', {
            status: 'Offen',
            due: d(18),
            project: rel('web'),
          }),
          row('Umzugsfirma anfragen', 'Request movers', {
            status: 'Offen',
            due: d(20),
            project: rel('move'),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '✅',
        L(
          l,
          'Hake "Erledigt" bei einer Aufgabe ab: Der Fortschritt des Projekts steigt automatisch.',
          'Tick "Done" on a task: the project\'s progress rises automatically.',
        ),
      ),
      h(2, L(l, 'Projekte', 'Projects')),
      dbBlock('projects'),
      h(2, L(l, 'Aufgaben', 'Tasks')),
      dbBlock('tasks'),
      meta(l),
    ],
  },
];
