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

/** Vorlagen für die tägliche Arbeit: Kunden, Vertrieb, Entwicklung, Inhalte, Zeiten, Rechnungen. */

export const WORK: Blueprint[] = [
  {
    key: 'crm',
    icon: '🤝',
    category: 'work',
    title: t('Kunden und Deals (CRM)', 'Customers and deals (CRM)'),
    description: t(
      'Kontakte und Verkaufschancen verknüpft; gewichteter Umsatz und Pipeline-Wert pro Kontakt',
      'Linked contacts and deals; weighted revenue and pipeline value per contact',
    ),
    databases: [
      {
        ref: 'contacts',
        title: t('Kontakte', 'Contacts'),
        titleName: t('Name', 'Name'),
        properties: [
          { ref: 'company', name: t('Firma', 'Company'), type: 'text' },
          {
            ref: 'kind',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Interessent', 'Lead', 'yellow'),
              o('Kunde', 'Customer', 'green'),
              o('Partner', 'Partner', 'purple'),
            ],
          },
          { ref: 'email', name: t('E-Mail', 'Email'), type: 'email' },
          { ref: 'phone', name: t('Telefon', 'Phone'), type: 'phone' },
          { ref: 'last', name: t('Letzter Kontakt', 'Last contact'), type: 'date' },
          {
            ref: 'pipeline',
            name: t('Pipeline-Wert', 'Pipeline value'),
            type: 'rollup',
            rollup: { relation: 'deals', target: 'value', aggregation: 'sum' },
          },
        ],
        views: [
          { name: t('Alle Kontakte', 'All contacts'), type: 'table' },
          { name: t('Nach Art', 'By type'), type: 'board', groupBy: 'kind' },
        ],
        rows: [
          row(
            'Alex Beispiel',
            'Alex Example',
            {
              company: t('Beispiel GmbH', 'Example Ltd'),
              kind: 'Kunde',
              email: 'alex@example.com',
              last: d(-3),
            },
            'alex',
          ),
          row(
            'Sam Muster',
            'Sam Sample',
            {
              company: t('Muster AG', 'Sample Inc'),
              kind: 'Interessent',
              email: 'sam@example.com',
              last: d(-12),
            },
            'sam',
          ),
        ],
      },
      {
        ref: 'deals',
        title: t('Deals', 'Deals'),
        titleName: t('Deal', 'Deal'),
        properties: [
          {
            ref: 'stage',
            name: t('Phase', 'Stage'),
            type: 'status',
            options: [
              o('Erstkontakt', 'Lead', 'gray', 'todo'),
              o('Angebot', 'Proposal', 'blue', 'in_progress'),
              o('Verhandlung', 'Negotiation', 'purple', 'in_progress'),
              o('Gewonnen', 'Won', 'green', 'complete'),
              o('Verloren', 'Lost', 'red', 'complete'),
            ],
          },
          { ref: 'value', name: t('Wert', 'Value'), type: 'number', config: EURO },
          { ref: 'prob', name: t('Wahrscheinlichkeit %', 'Probability %'), type: 'number' },
          { ref: 'close', name: t('Abschluss bis', 'Close date'), type: 'date' },
          { ref: 'owner', name: t('Verantwortlich', 'Owner'), type: 'person' },
          {
            ref: 'contact',
            name: t('Kontakt', 'Contact'),
            type: 'relation',
            relation: { db: 'contacts', reverse: { ref: 'deals', name: t('Deals', 'Deals') } },
          },
          {
            ref: 'weighted',
            name: t('Gewichtet', 'Weighted'),
            type: 'formula',
            formula: t(
              'round(prop("Wert") * prop("Wahrscheinlichkeit %") / 100, 2)',
              'round(prop("Value") * prop("Probability %") / 100, 2)',
            ),
          },
        ],
        views: [
          { name: t('Pipeline', 'Pipeline'), type: 'board', groupBy: 'stage' },
          {
            name: t('Tabelle', 'Table'),
            type: 'table',
            sorts: [{ ref: 'close', direction: 'asc' }],
          },
          { name: t('Abschlüsse', 'Close dates'), type: 'calendar', date: 'close' },
        ],
        rows: [
          row('Jahreslizenz', 'Annual licence', {
            stage: 'Verhandlung',
            value: 12000,
            prob: 70,
            close: d(14),
            contact: rel('alex'),
          }),
          row('Beratungspaket', 'Consulting package', {
            stage: 'Angebot',
            value: 4500,
            prob: 40,
            close: d(30),
            contact: rel('sam'),
          }),
          row('Wartungsvertrag', 'Maintenance contract', {
            stage: 'Gewonnen',
            value: 3000,
            prob: 100,
            close: d(-5),
            contact: rel('alex'),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '💼',
        L(
          l,
          'Verknüpfe jeden Deal mit einem Kontakt. "Gewichtet" rechnet Wert mal Wahrscheinlichkeit, der Kontakt zeigt die Summe seiner Deals.',
          'Link every deal to a contact. "Weighted" is value times probability, the contact shows the total of its deals.',
        ),
      ),
      h(2, L(l, 'Deals', 'Deals')),
      dbBlock('deals'),
      h(2, L(l, 'Kontakte', 'Contacts')),
      dbBlock('contacts'),
      meta(l),
    ],
  },
  {
    key: 'job-applications',
    icon: '📨',
    category: 'work',
    title: t('Bewerbungen', 'Job applications'),
    description: t(
      'Eigene Bewerbungen verfolgen: Firma, Stelle, Status, Gehalt, Fristen und Gespräche',
      'Track your own applications: company, role, status, salary, deadlines and interviews',
    ),
    databases: [
      {
        ref: 'apps',
        title: t('Bewerbungen', 'Applications'),
        titleName: t('Firma', 'Company'),
        properties: [
          { ref: 'role', name: t('Stelle', 'Role'), type: 'text' },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Interessant', 'Interested', 'gray', 'todo'),
              o('Beworben', 'Applied', 'blue', 'in_progress'),
              o('Gespräch', 'Interview', 'purple', 'in_progress'),
              o('Angebot', 'Offer', 'green', 'complete'),
              o('Absage', 'Rejected', 'red', 'complete'),
            ],
          },
          { ref: 'applied', name: t('Beworben am', 'Applied on'), type: 'date' },
          { ref: 'next', name: t('Nächster Termin', 'Next date'), type: 'date' },
          {
            ref: 'salary',
            name: t('Gehalt (Jahr)', 'Salary (year)'),
            type: 'number',
            config: EURO,
          },
          { ref: 'link', name: t('Stellenanzeige', 'Job posting'), type: 'url' },
          { ref: 'contact', name: t('Ansprechperson', 'Contact'), type: 'text' },
          {
            ref: 'mode',
            name: t('Arbeitsort', 'Work mode'),
            type: 'select',
            options: [
              o('Vor Ort', 'On site', 'blue'),
              o('Hybrid', 'Hybrid', 'purple'),
              o('Remote', 'Remote', 'green'),
            ],
          },
        ],
        views: [
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
          {
            name: t('Alle', 'All'),
            type: 'table',
            sorts: [{ ref: 'applied', direction: 'desc' }],
          },
          { name: t('Termine', 'Dates'), type: 'calendar', date: 'next' },
        ],
        rows: [
          row('Beispiel GmbH', 'Example Ltd', {
            role: t('Projektleitung', 'Project manager'),
            status: 'Gespräch',
            applied: d(-10),
            next: d(3),
            mode: 'Hybrid',
            link: 'https://jotion.example.com/jobs/1',
          }),
          row('Muster AG', 'Sample Inc', {
            role: t('Teamleitung', 'Team lead'),
            status: 'Beworben',
            applied: d(-4),
            mode: 'Remote',
          }),
          row('Probe KG', 'Test & Co', {
            role: t('Assistenz', 'Assistant'),
            status: 'Interessant',
            mode: 'Vor Ort',
          }),
        ],
      },
    ],
    content: (l) => [
      dbBlock('apps'),
      h(2, L(l, 'Vor jedem Gespräch', 'Before every interview')),
      todos(
        l === 'de'
          ? [
              'Website und Neuigkeiten der Firma lesen',
              'Drei Beispiele aus der eigenen Arbeit vorbereiten',
              'Eigene Fragen notieren',
              'Gehaltsvorstellung festlegen',
            ]
          : [
              'Read the company website and news',
              'Prepare three examples from your work',
              'Write down your own questions',
              'Decide on your salary expectation',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'onboarding',
    icon: '🚀',
    category: 'work',
    title: t('Onboarding neuer Kolleg:innen', 'Employee onboarding'),
    description: t(
      'Checkliste nach Phasen vom Vertrag bis zum ersten Monat, mit Zuständigen und Terminen',
      'Checklist by phase from contract to the first month, with owners and dates',
    ),
    databases: [
      {
        ref: 'steps',
        title: t('Onboarding-Schritte', 'Onboarding steps'),
        titleName: t('Schritt', 'Step'),
        properties: [
          {
            ref: 'phase',
            name: t('Phase', 'Phase'),
            type: 'select',
            options: [
              o('Vor dem Start', 'Before day one', 'gray'),
              o('Erster Tag', 'First day', 'blue'),
              o('Erste Woche', 'First week', 'purple'),
              o('Erster Monat', 'First month', 'green'),
            ],
          },
          { ref: 'owner', name: t('Zuständig', 'Owner'), type: 'person' },
          { ref: 'due', name: t('Bis', 'Due'), type: 'date' },
          { ref: 'done', name: t('Erledigt', 'Done'), type: 'checkbox' },
        ],
        views: [
          { name: t('Nach Phase', 'By phase'), type: 'board', groupBy: 'phase' },
          {
            name: t('Checkliste', 'Checklist'),
            type: 'table',
            sorts: [{ ref: 'due', direction: 'asc' }],
          },
        ],
        rows: [
          row('Laptop und Zugänge bestellen', 'Order laptop and accounts', {
            phase: 'Vor dem Start',
            due: d(-3),
            done: true,
          }),
          row('Willkommens-E-Mail senden', 'Send welcome email', {
            phase: 'Vor dem Start',
            due: d(-1),
          }),
          row('Team vorstellen und Rundgang', 'Team intro and tour', {
            phase: 'Erster Tag',
            due: d(0),
          }),
          row('Pate oder Patin zuweisen', 'Assign a buddy', { phase: 'Erster Tag', due: d(0) }),
          row('Erste kleine Aufgabe abschließen', 'Finish a first small task', {
            phase: 'Erste Woche',
            due: d(5),
          }),
          row('Feedbackgespräch nach 30 Tagen', 'Feedback talk after 30 days', {
            phase: 'Erster Monat',
            due: d(30),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '👋',
        L(
          l,
          'Dupliziere diese Seite für jede neue Person. Zuständige sehen ihre Schritte im Board.',
          'Duplicate this page for every new person. Owners see their steps on the board.',
        ),
      ),
      dbBlock('steps'),
      h(2, L(l, 'Wichtige Links', 'Useful links')),
      bullets(
        l === 'de'
          ? ['Organigramm', 'Urlaubsantrag', 'IT-Hilfe', 'Wiki']
          : ['Org chart', 'Time off request', 'IT help', 'Wiki'],
      ),
      meta(l),
    ],
  },
  {
    key: 'bug-tracker',
    icon: '🐞',
    category: 'work',
    title: t('Fehler-Tracker', 'Bug tracker'),
    description: t(
      'Fehler mit Nummer, Schweregrad, Bereich und Zuständigen; Board für die Bearbeitung',
      'Bugs with ID, severity, area and assignee; board for triage',
    ),
    databases: [
      {
        ref: 'bugs',
        title: t('Fehler', 'Bugs'),
        titleName: t('Fehler', 'Bug'),
        properties: [
          { ref: 'id', name: t('Nr.', 'ID'), type: 'unique_id', config: { prefix: 'BUG' } },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Neu', 'New', 'gray', 'todo'),
              o('Bestätigt', 'Confirmed', 'yellow', 'todo'),
              o('In Arbeit', 'In progress', 'blue', 'in_progress'),
              o('Im Test', 'In review', 'purple', 'in_progress'),
              o('Behoben', 'Fixed', 'green', 'complete'),
            ],
          },
          {
            ref: 'severity',
            name: t('Schweregrad', 'Severity'),
            type: 'select',
            options: [
              o('Kritisch', 'Critical', 'red'),
              o('Hoch', 'High', 'orange'),
              o('Mittel', 'Medium', 'yellow'),
              o('Gering', 'Low', 'gray'),
            ],
          },
          {
            ref: 'area',
            name: t('Bereich', 'Area'),
            type: 'select',
            options: [
              o('Oberfläche', 'UI', 'blue'),
              o('Server', 'Backend', 'purple'),
              o('Mobil', 'Mobile', 'green'),
            ],
          },
          { ref: 'assignee', name: t('Zuständig', 'Assignee'), type: 'person' },
          { ref: 'steps', name: t('Schritte zum Nachstellen', 'Steps to reproduce'), type: 'text' },
          { ref: 'reported', name: t('Gemeldet', 'Reported'), type: 'created_time' },
        ],
        views: [
          { name: t('Board', 'Board'), type: 'board', groupBy: 'status' },
          {
            name: t('Nach Schweregrad', 'By severity'),
            type: 'table',
            sorts: [{ ref: 'severity', direction: 'asc' }],
          },
          { name: t('Nach Bereich', 'By area'), type: 'board', groupBy: 'area' },
        ],
        rows: [
          row('Anmeldung schlägt bei langen Passwörtern fehl', 'Login fails with long passwords', {
            status: 'Bestätigt',
            severity: 'Hoch',
            area: 'Server',
            steps: t(
              '1. Passwort mit 80 Zeichen setzen 2. Anmelden',
              '1. Set an 80 character password 2. Log in',
            ),
          }),
          row('Knopf auf dem Handy abgeschnitten', 'Button cut off on mobile', {
            status: 'Neu',
            severity: 'Mittel',
            area: 'Mobil',
          }),
          row('Tippfehler im Menü', 'Typo in menu', {
            status: 'Behoben',
            severity: 'Gering',
            area: 'Oberfläche',
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🧪',
        L(
          l,
          'Ein guter Fehlerbericht enthält: was passiert ist, was erwartet war und die Schritte zum Nachstellen.',
          'A good bug report says what happened, what was expected and how to reproduce it.',
        ),
      ),
      dbBlock('bugs'),
      meta(l),
    ],
  },
  {
    key: 'content-calendar',
    icon: '📣',
    category: 'work',
    title: t('Redaktionsplan', 'Content calendar'),
    description: t(
      'Beiträge für Blog, Newsletter und soziale Medien planen, mit Kanal, Format und Termin',
      'Plan posts for blog, newsletter and social media with channel, format and date',
    ),
    databases: [
      {
        ref: 'posts',
        title: t('Beiträge', 'Posts'),
        titleName: t('Beitrag', 'Post'),
        properties: [
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Idee', 'Idea', 'gray', 'todo'),
              o('Entwurf', 'Draft', 'yellow', 'in_progress'),
              o('Freigabe', 'Review', 'purple', 'in_progress'),
              o('Geplant', 'Scheduled', 'blue', 'in_progress'),
              o('Veröffentlicht', 'Published', 'green', 'complete'),
            ],
          },
          { ref: 'date', name: t('Veröffentlichung', 'Publish date'), type: 'date' },
          {
            ref: 'channel',
            name: t('Kanäle', 'Channels'),
            type: 'multi_select',
            options: [
              o('Blog', 'Blog', 'blue'),
              o('Newsletter', 'Newsletter', 'purple'),
              o('Instagram', 'Instagram', 'pink'),
              o('LinkedIn', 'LinkedIn', 'green'),
            ],
          },
          {
            ref: 'format',
            name: t('Format', 'Format'),
            type: 'select',
            options: [
              o('Artikel', 'Article', 'blue'),
              o('Video', 'Video', 'red'),
              o('Bild', 'Image', 'orange'),
            ],
          },
          { ref: 'author', name: t('Autor:in', 'Author'), type: 'person' },
          { ref: 'link', name: t('Link', 'Link'), type: 'url' },
        ],
        views: [
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'date', direction: 'asc' }] },
        ],
        rows: [
          row('10 Tipps für den Start', '10 tips to get started', {
            status: 'Entwurf',
            date: d(3),
            channel: 'Blog',
            format: 'Artikel',
          }),
          row('Monatsrückblick', 'Monthly recap', {
            status: 'Geplant',
            date: d(7),
            channel: 'Newsletter',
            format: 'Artikel',
          }),
          row('Blick hinter die Kulissen', 'Behind the scenes', {
            status: 'Idee',
            date: d(10),
            channel: 'Instagram',
            format: 'Video',
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('posts'), meta(l)],
  },
  {
    key: 'sprint',
    icon: '🏃',
    category: 'work',
    title: t('Sprint-Planung', 'Sprint planning'),
    description: t(
      'Backlog und Sprints mit Story Points, Typ und Zuständigen; Board für den laufenden Sprint',
      'Backlog and sprints with story points, type and assignee; board for the current sprint',
    ),
    databases: [
      {
        ref: 'items',
        title: t('Backlog', 'Backlog'),
        titleName: t('Eintrag', 'Item'),
        properties: [
          { ref: 'status', name: t('Status', 'Status'), type: 'status', options: STATUS },
          {
            ref: 'sprint',
            name: t('Sprint', 'Sprint'),
            type: 'select',
            options: [
              o('Backlog', 'Backlog', 'gray'),
              o('Sprint 1', 'Sprint 1', 'blue'),
              o('Sprint 2', 'Sprint 2', 'purple'),
            ],
          },
          {
            ref: 'type',
            name: t('Typ', 'Type'),
            type: 'select',
            options: [
              o('Funktion', 'Feature', 'green'),
              o('Fehler', 'Bug', 'red'),
              o('Technik', 'Chore', 'gray'),
            ],
          },
          { ref: 'points', name: t('Story Points', 'Story points'), type: 'number' },
          { ref: 'assignee', name: t('Zuständig', 'Assignee'), type: 'person' },
          { ref: 'prio', name: t('Priorität', 'Priority'), type: 'select', options: PRIORITY },
        ],
        views: [
          { name: t('Sprint-Board', 'Sprint board'), type: 'board', groupBy: 'status' },
          { name: t('Nach Sprint', 'By sprint'), type: 'board', groupBy: 'sprint' },
          {
            name: t('Backlog', 'Backlog'),
            type: 'table',
            sorts: [{ ref: 'prio', direction: 'asc' }],
          },
        ],
        rows: [
          row('Suche nach Datum filtern', 'Filter search by date', {
            status: 'In Arbeit',
            sprint: 'Sprint 1',
            type: 'Funktion',
            points: 5,
            prio: 'Hoch',
          }),
          row('Fehler beim Export beheben', 'Fix export bug', {
            status: 'Offen',
            sprint: 'Sprint 1',
            type: 'Fehler',
            points: 3,
            prio: 'Hoch',
          }),
          row('Abhängigkeiten aktualisieren', 'Update dependencies', {
            status: 'Offen',
            sprint: 'Backlog',
            type: 'Technik',
            points: 2,
            prio: 'Niedrig',
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '📐',
        L(
          l,
          'Tipp: Unter der Spalte "Story Points" auf "Berechnen" und "Summe" klicken, um die Last je Sprint zu sehen.',
          'Tip: click "Calculate" and "Sum" below "Story points" to see the load per sprint.',
        ),
      ),
      dbBlock('items'),
      h(2, L(l, 'Sprint-Ablauf', 'Sprint routine')),
      numbered(
        l === 'de'
          ? [
              'Planung: Ziel und Einträge wählen',
              'Täglich 15 Minuten Abstimmung',
              'Vorstellung der Ergebnisse',
              'Retrospektive',
            ]
          : [
              'Planning: choose goal and items',
              'Daily 15 minute stand-up',
              'Sprint review',
              'Retrospective',
            ],
      ),
      meta(l),
    ],
  },
  {
    key: 'time-tracking',
    icon: '⏱️',
    category: 'work',
    title: t('Zeiterfassung', 'Time tracking'),
    description: t(
      'Arbeitszeiten je Projekt erfassen; abrechenbare Beträge werden aus Stunden und Satz berechnet',
      'Log hours per project; billable amounts are calculated from hours and rate',
    ),
    databases: [
      {
        ref: 'entries',
        title: t('Zeiten', 'Time entries'),
        titleName: t('Tätigkeit', 'Activity'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'project',
            name: t('Projekt', 'Project'),
            type: 'select',
            options: [
              o('Website', 'Website', 'blue'),
              o('Beratung', 'Consulting', 'purple'),
              o('Intern', 'Internal', 'gray'),
            ],
          },
          { ref: 'hours', name: t('Stunden', 'Hours'), type: 'number' },
          { ref: 'rate', name: t('Stundensatz', 'Hourly rate'), type: 'number', config: EURO },
          { ref: 'billable', name: t('Abrechenbar', 'Billable'), type: 'checkbox' },
          { ref: 'billed', name: t('Abgerechnet', 'Invoiced'), type: 'checkbox' },
          {
            ref: 'amount',
            name: t('Betrag', 'Amount'),
            type: 'formula',
            formula: t(
              'if(prop("Abrechenbar"), round(prop("Stunden") * prop("Stundensatz"), 2), 0)',
              'if(prop("Billable"), round(prop("Hours") * prop("Hourly rate"), 2), 0)',
            ),
          },
        ],
        views: [
          {
            name: t('Alle Zeiten', 'All entries'),
            type: 'table',
            sorts: [{ ref: 'date', direction: 'desc' }],
          },
          { name: t('Nach Projekt', 'By project'), type: 'board', groupBy: 'project' },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
        ],
        rows: [
          row('Startseite gestalten', 'Design home page', {
            date: d(-2),
            project: 'Website',
            hours: 3.5,
            rate: 80,
            billable: true,
          }),
          row('Workshop vorbereiten', 'Prepare workshop', {
            date: d(-1),
            project: 'Beratung',
            hours: 2,
            rate: 95,
            billable: true,
          }),
          row('Teamtreffen', 'Team meeting', {
            date: d(0),
            project: 'Intern',
            hours: 1,
            rate: 0,
            billable: false,
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🧾',
        L(
          l,
          'Summiere "Stunden" und "Betrag" über "Berechnen" unter der Tabelle. Hake "Abgerechnet" ab, sobald die Rechnung raus ist.',
          'Sum "Hours" and "Amount" via "Calculate" below the table. Tick "Invoiced" once the invoice is sent.',
        ),
      ),
      dbBlock('entries'),
      meta(l),
    ],
  },
  {
    key: 'invoices',
    icon: '🧾',
    category: 'work',
    title: t('Rechnungen', 'Invoices'),
    description: t(
      'Rechnungen mit Nummer, Netto, Steuer und Fälligkeit; Brutto und überfällige Rechnungen werden erkannt',
      'Invoices with number, net, tax and due date; gross and overdue invoices are calculated',
    ),
    databases: [
      {
        ref: 'invoices',
        title: t('Rechnungen', 'Invoices'),
        titleName: t('Kunde', 'Client'),
        properties: [
          {
            ref: 'no',
            name: t('Rechnungsnr.', 'Invoice no.'),
            type: 'unique_id',
            config: { prefix: 'RE' },
          },
          { ref: 'net', name: t('Netto', 'Net'), type: 'number', config: EURO },
          { ref: 'tax', name: t('Steuersatz %', 'Tax rate %'), type: 'number' },
          { ref: 'issued', name: t('Rechnungsdatum', 'Issue date'), type: 'date' },
          { ref: 'due', name: t('Fällig am', 'Due date'), type: 'date' },
          { ref: 'paid', name: t('Bezahlt', 'Paid'), type: 'checkbox' },
          {
            ref: 'gross',
            name: t('Brutto', 'Gross'),
            type: 'formula',
            formula: t(
              'round(prop("Netto") * (1 + prop("Steuersatz %") / 100), 2)',
              'round(prop("Net") * (1 + prop("Tax rate %") / 100), 2)',
            ),
          },
          {
            ref: 'state',
            name: t('Zahlungsstand', 'Payment state'),
            type: 'formula',
            formula: t(
              'ifs(prop("Bezahlt"), "✅ Bezahlt", empty(prop("Fällig am")), "Offen", dateBetween(today(), prop("Fällig am"), "days") > 0, "⏰ Überfällig", "Offen")',
              'ifs(prop("Paid"), "✅ Paid", empty(prop("Due date")), "Open", dateBetween(today(), prop("Due date"), "days") > 0, "⏰ Overdue", "Open")',
            ),
          },
        ],
        views: [
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'issued', direction: 'desc' }] },
          { name: t('Fälligkeiten', 'Due dates'), type: 'calendar', date: 'due' },
        ],
        rows: [
          row('Beispiel GmbH', 'Example Ltd', {
            net: 1200,
            tax: 19,
            issued: d(-40),
            due: d(-10),
            paid: true,
          }),
          row('Muster AG', 'Sample Inc', { net: 850, tax: 19, issued: d(-20), due: d(-2) }),
          row('Probe KG', 'Test & Co', { net: 400, tax: 7, issued: d(-1), due: d(13) }),
        ],
      },
    ],
    content: (l) => [dbBlock('invoices'), meta(l)],
  },
  {
    key: 'feature-requests',
    icon: '💡',
    category: 'work',
    title: t('Ideen und Wünsche', 'Feature requests'),
    description: t(
      'Wünsche von Kunden und Team sammeln, nach Nutzen und Aufwand bewerten; Priorität wird berechnet',
      'Collect requests from customers and team, rate value and effort; priority is calculated',
    ),
    databases: [
      {
        ref: 'ideas',
        title: t('Wünsche', 'Requests'),
        titleName: t('Wunsch', 'Request'),
        properties: [
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Neu', 'New', 'gray', 'todo'),
              o('Geplant', 'Planned', 'blue', 'in_progress'),
              o('Umgesetzt', 'Shipped', 'green', 'complete'),
              o('Abgelehnt', 'Declined', 'red', 'complete'),
            ],
          },
          { ref: 'votes', name: t('Stimmen', 'Votes'), type: 'number' },
          { ref: 'value', name: t('Nutzen (1-5)', 'Value (1-5)'), type: 'number' },
          { ref: 'effort', name: t('Aufwand (1-5)', 'Effort (1-5)'), type: 'number' },
          { ref: 'from', name: t('Gewünscht von', 'Requested by'), type: 'text' },
          {
            ref: 'score',
            name: t('Priorität', 'Priority score'),
            type: 'formula',
            formula: t(
              'if(prop("Aufwand (1-5)") == 0, 0, round(prop("Nutzen (1-5)") / prop("Aufwand (1-5)") * 10) / 10)',
              'if(prop("Effort (1-5)") == 0, 0, round(prop("Value (1-5)") / prop("Effort (1-5)") * 10) / 10)',
            ),
          },
        ],
        views: [
          {
            name: t('Nach Priorität', 'By priority'),
            type: 'table',
            sorts: [{ ref: 'score', direction: 'desc' }],
          },
          { name: t('Status', 'Status'), type: 'board', groupBy: 'status' },
        ],
        rows: [
          row('Dunkles Design', 'Dark mode', {
            status: 'Geplant',
            votes: 12,
            value: 4,
            effort: 2,
            from: t('Kunden', 'Customers'),
          }),
          row('Export als PDF', 'Export as PDF', {
            status: 'Neu',
            votes: 7,
            value: 3,
            effort: 3,
            from: t('Vertrieb', 'Sales'),
          }),
          row('App für die Uhr', 'Watch app', { status: 'Neu', votes: 1, value: 1, effort: 5 }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '⚖️',
        L(
          l,
          'Priorität = Nutzen geteilt durch Aufwand. Hoher Nutzen bei wenig Aufwand steht oben.',
          'Priority = value divided by effort. High value with little effort comes first.',
        ),
      ),
      dbBlock('ideas'),
      meta(l),
    ],
  },
  {
    key: 'processes',
    icon: '📘',
    category: 'work',
    title: t('Arbeitsanweisungen (SOPs)', 'Standard procedures (SOPs)'),
    description: t(
      'Abläufe dokumentieren mit Bereich, Verantwortlichen und Prüftermin; fällige Überarbeitungen sichtbar',
      'Document procedures with area, owner and review date; due reviews stand out',
    ),
    databases: [
      {
        ref: 'sops',
        title: t('Abläufe', 'Procedures'),
        titleName: t('Ablauf', 'Procedure'),
        properties: [
          {
            ref: 'area',
            name: t('Bereich', 'Area'),
            type: 'select',
            options: [
              o('Verwaltung', 'Admin', 'orange'),
              o('Kundenservice', 'Support', 'green'),
              o('IT', 'IT', 'blue'),
              o('Personal', 'People', 'purple'),
            ],
          },
          {
            ref: 'status',
            name: t('Status', 'Status'),
            type: 'status',
            options: [
              o('Entwurf', 'Draft', 'gray', 'todo'),
              o('Gültig', 'Active', 'green', 'complete'),
              o('Überarbeiten', 'Needs update', 'orange', 'in_progress'),
            ],
          },
          { ref: 'owner', name: t('Verantwortlich', 'Owner'), type: 'person' },
          { ref: 'review', name: t('Nächste Prüfung', 'Next review'), type: 'date' },
          { ref: 'edited', name: t('Zuletzt geändert', 'Last edited'), type: 'last_edited_time' },
        ],
        views: [
          { name: t('Nach Bereich', 'By area'), type: 'board', groupBy: 'area' },
          {
            name: t('Prüftermine', 'Reviews'),
            type: 'table',
            sorts: [{ ref: 'review', direction: 'asc' }],
          },
        ],
        rows: [
          row('Urlaub beantragen', 'Request time off', {
            area: 'Personal',
            status: 'Gültig',
            review: d(90),
          }),
          row('Neues Konto anlegen', 'Create a new account', {
            area: 'IT',
            status: 'Überarbeiten',
            review: d(-5),
          }),
          row('Reklamation bearbeiten', 'Handle a complaint', {
            area: 'Kundenservice',
            status: 'Entwurf',
            review: d(30),
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '📘',
        L(
          l,
          'Öffne einen Ablauf und beschreibe ihn Schritt für Schritt: Zweck, Auslöser, Schritte, Ergebnis.',
          'Open a procedure and describe it step by step: purpose, trigger, steps, result.',
        ),
      ),
      dbBlock('sops'),
      meta(l),
    ],
  },
];
