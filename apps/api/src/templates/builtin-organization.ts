import {
  EURO,
  L,
  STATUS,
  WEEK,
  bullets,
  callout,
  d,
  dbBlock,
  h,
  meta,
  o,
  row,
  t,
  todos,
  type Blueprint,
} from './builtin-kit';

/** Vorlagen zum Organisieren: Haushalt, Umzug, Veranstaltungen, Verein, Inventar, Reisen, Dienste. */

const PEOPLE = [o('Alex', 'Alex', 'blue'), o('Sam', 'Sam', 'green'), o('Kim', 'Kim', 'purple')];

export const ORGANIZATION: Blueprint[] = [
  {
    key: 'chores',
    icon: '🧹',
    category: 'organization',
    title: t('Haushaltsplan', 'Chore chart'),
    description: t(
      'Aufgaben im Haushalt fair verteilen: wer, welcher Raum, wie oft und an welchem Tag',
      'Share chores fairly: who, which room, how often and on which day',
    ),
    databases: [
      {
        ref: 'chores',
        title: t('Hausarbeiten', 'Chores'),
        titleName: t('Aufgabe', 'Chore'),
        properties: [
          { ref: 'who', name: t('Wer', 'Who'), type: 'select', options: PEOPLE },
          {
            ref: 'day',
            name: t('Tag', 'Day'),
            type: 'select',
            options: WEEK.map((x) => ({ name: x, color: 'default' as const })),
          },
          {
            ref: 'room',
            name: t('Raum', 'Room'),
            type: 'select',
            options: [
              o('Küche', 'Kitchen', 'orange'),
              o('Bad', 'Bathroom', 'blue'),
              o('Wohnzimmer', 'Living room', 'green'),
              o('Draußen', 'Outside', 'brown'),
            ],
          },
          {
            ref: 'every',
            name: t('Rhythmus', 'Frequency'),
            type: 'select',
            options: [
              o('Täglich', 'Daily', 'red'),
              o('Wöchentlich', 'Weekly', 'yellow'),
              o('Monatlich', 'Monthly', 'gray'),
            ],
          },
          { ref: 'done', name: t('Erledigt', 'Done'), type: 'checkbox' },
        ],
        views: [
          { name: t('Woche', 'Week'), type: 'board', groupBy: 'day' },
          { name: t('Nach Person', 'By person'), type: 'board', groupBy: 'who' },
          { name: t('Alle', 'All'), type: 'table' },
        ],
        rows: [
          row('Spülmaschine ausräumen', 'Empty dishwasher', {
            who: 'Alex',
            day: WEEK[0]!,
            room: 'Küche',
            every: 'Täglich',
          }),
          row('Bad putzen', 'Clean bathroom', {
            who: 'Sam',
            day: WEEK[2]!,
            room: 'Bad',
            every: 'Wöchentlich',
          }),
          row('Staubsaugen', 'Vacuum', {
            who: 'Kim',
            day: WEEK[5]!,
            room: 'Wohnzimmer',
            every: 'Wöchentlich',
          }),
          row('Müll rausbringen', 'Take out the bins', {
            who: 'Alex',
            day: WEEK[3]!,
            room: 'Draußen',
            every: 'Wöchentlich',
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🔁',
        L(
          l,
          'Sonntags alle Häkchen zurücksetzen. Tipp: Mit Automatisierungen geht das auch automatisch.',
          'Reset all ticks on Sunday. Tip: automations can do that for you.',
        ),
      ),
      dbBlock('chores'),
      meta(l),
    ],
  },
  {
    key: 'moving',
    icon: '📦',
    category: 'organization',
    title: t('Umzugsplaner', 'Moving planner'),
    description: t(
      'Aufgaben nach Zeitplan bis zum Umzugstag und eine Kistenliste mit Inhalt und Zielraum',
      'Tasks on a timeline up to moving day and a box list with contents and target room',
    ),
    databases: [
      {
        ref: 'tasks',
        title: t('Umzugsaufgaben', 'Moving tasks'),
        titleName: t('Aufgabe', 'Task'),
        properties: [
          {
            ref: 'phase',
            name: t('Wann', 'When'),
            type: 'select',
            options: [
              o('8 Wochen vorher', '8 weeks before', 'gray'),
              o('4 Wochen vorher', '4 weeks before', 'blue'),
              o('1 Woche vorher', '1 week before', 'purple'),
              o('Umzugstag', 'Moving day', 'red'),
              o('Danach', 'Afterwards', 'green'),
            ],
          },
          { ref: 'due', name: t('Bis', 'Due'), type: 'date' },
          { ref: 'status', name: t('Status', 'Status'), type: 'status', options: STATUS },
        ],
        views: [
          { name: t('Zeitplan', 'Timeline'), type: 'board', groupBy: 'phase' },
          { name: t('Liste', 'List'), type: 'table', sorts: [{ ref: 'due', direction: 'asc' }] },
        ],
        rows: [
          row('Alte Wohnung kündigen', 'Give notice on old flat', {
            phase: '8 Wochen vorher',
            due: d(-20),
            status: 'Erledigt',
          }),
          row('Umzugsfirma oder Helfer organisieren', 'Book movers or helpers', {
            phase: '4 Wochen vorher',
            due: d(5),
            status: 'In Arbeit',
          }),
          row('Nachsendeauftrag stellen', 'Set up mail forwarding', {
            phase: '1 Woche vorher',
            due: d(25),
            status: 'Offen',
          }),
          row('Zählerstände notieren', 'Note meter readings', {
            phase: 'Umzugstag',
            due: d(32),
            status: 'Offen',
          }),
          row('Adresse ummelden', 'Register new address', {
            phase: 'Danach',
            due: d(40),
            status: 'Offen',
          }),
        ],
      },
      {
        ref: 'boxes',
        title: t('Kisten', 'Boxes'),
        titleName: t('Inhalt', 'Contents'),
        properties: [
          { ref: 'no', name: t('Kiste', 'Box'), type: 'unique_id', config: { prefix: 'K' } },
          {
            ref: 'room',
            name: t('Zielraum', 'Target room'),
            type: 'select',
            options: [
              o('Küche', 'Kitchen', 'orange'),
              o('Schlafzimmer', 'Bedroom', 'purple'),
              o('Wohnzimmer', 'Living room', 'green'),
              o('Keller', 'Basement', 'brown'),
            ],
          },
          { ref: 'fragile', name: t('Zerbrechlich', 'Fragile'), type: 'checkbox' },
          { ref: 'unpacked', name: t('Ausgepackt', 'Unpacked'), type: 'checkbox' },
        ],
        views: [
          { name: t('Nach Raum', 'By room'), type: 'board', groupBy: 'room' },
          { name: t('Alle Kisten', 'All boxes'), type: 'table' },
        ],
        rows: [
          row('Teller und Gläser', 'Plates and glasses', { room: 'Küche', fragile: true }),
          row('Bücher', 'Books', { room: 'Wohnzimmer' }),
          row('Winterkleidung', 'Winter clothes', { room: 'Schlafzimmer' }),
        ],
      },
    ],
    content: (l) => [
      h(2, L(l, 'Aufgaben', 'Tasks')),
      dbBlock('tasks'),
      h(2, L(l, 'Kisten', 'Boxes')),
      callout(
        '🏷️',
        L(
          l,
          'Schreib die Kistennummer auf die Kiste. So findest du alles in der Liste wieder.',
          'Write the box number on the box so you can find everything in the list.',
        ),
      ),
      dbBlock('boxes'),
      meta(l),
    ],
  },
  {
    key: 'event',
    icon: '🎉',
    category: 'organization',
    title: t('Veranstaltungsplanung', 'Event planning'),
    description: t(
      'Aufgaben, Gästeliste mit Zu- und Absagen sowie Ausgaben für Feiern, Feste und Firmenevents',
      'Tasks, guest list with RSVPs and expenses for parties, festivals and company events',
    ),
    databases: [
      {
        ref: 'tasks',
        title: t('Aufgaben', 'Tasks'),
        titleName: t('Aufgabe', 'Task'),
        properties: [
          { ref: 'status', name: t('Status', 'Status'), type: 'status', options: STATUS },
          { ref: 'who', name: t('Zuständig', 'Owner'), type: 'person' },
          { ref: 'due', name: t('Bis', 'Due'), type: 'date' },
          { ref: 'cost', name: t('Kosten', 'Cost'), type: 'number', config: EURO },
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
          row('Location buchen', 'Book venue', { status: 'Erledigt', due: d(-10), cost: 450 }),
          row('Einladungen verschicken', 'Send invitations', { status: 'In Arbeit', due: d(3) }),
          row('Essen bestellen', 'Order catering', { status: 'Offen', due: d(14), cost: 600 }),
          row('Musik organisieren', 'Arrange music', { status: 'Offen', due: d(18) }),
        ],
      },
      {
        ref: 'guests',
        title: t('Gästeliste', 'Guest list'),
        titleName: t('Name', 'Name'),
        properties: [
          {
            ref: 'rsvp',
            name: t('Antwort', 'RSVP'),
            type: 'select',
            options: [
              o('Zugesagt', 'Yes', 'green'),
              o('Vielleicht', 'Maybe', 'yellow'),
              o('Abgesagt', 'No', 'red'),
              o('Keine Antwort', 'No reply', 'gray'),
            ],
          },
          { ref: 'plus', name: t('Begleitung', 'Plus one'), type: 'checkbox' },
          {
            ref: 'diet',
            name: t('Essen', 'Diet'),
            type: 'multi_select',
            options: [
              o('Vegetarisch', 'Vegetarian', 'green'),
              o('Vegan', 'Vegan', 'blue'),
              o('Glutenfrei', 'Gluten free', 'orange'),
            ],
          },
          { ref: 'email', name: t('E-Mail', 'Email'), type: 'email' },
        ],
        views: [
          { name: t('Nach Antwort', 'By RSVP'), type: 'board', groupBy: 'rsvp' },
          { name: t('Liste', 'List'), type: 'table' },
        ],
        rows: [
          row('Alex', 'Alex', {
            rsvp: 'Zugesagt',
            plus: true,
            diet: 'Vegetarisch',
            email: 'alex@example.com',
          }),
          row('Sam', 'Sam', { rsvp: 'Vielleicht' }),
          row('Kim', 'Kim', { rsvp: 'Keine Antwort' }),
        ],
      },
    ],
    content: (l) => [
      h(2, L(l, 'Eckdaten', 'Key facts')),
      bullets(
        l === 'de'
          ? ['Datum: ', 'Ort: ', 'Budget: ', 'Anzahl Gäste: ']
          : ['Date: ', 'Venue: ', 'Budget: ', 'Number of guests: '],
      ),
      h(2, L(l, 'Aufgaben', 'Tasks')),
      dbBlock('tasks'),
      h(2, L(l, 'Gäste', 'Guests')),
      dbBlock('guests'),
      meta(l),
    ],
  },
  {
    key: 'club',
    icon: '🏅',
    category: 'organization',
    title: t('Vereinsverwaltung', 'Club management'),
    description: t(
      'Mitglieder mit Beitrag, Rolle und Kontakt sowie Vereinstermine im Kalender',
      'Members with fees, role and contact, plus club events in a calendar',
    ),
    databases: [
      {
        ref: 'members',
        title: t('Mitglieder', 'Members'),
        titleName: t('Name', 'Name'),
        properties: [
          {
            ref: 'no',
            name: t('Mitgliedsnr.', 'Member no.'),
            type: 'unique_id',
            config: { prefix: 'M' },
          },
          {
            ref: 'role',
            name: t('Rolle', 'Role'),
            type: 'select',
            options: [
              o('Vorstand', 'Board', 'purple'),
              o('Trainer:in', 'Coach', 'blue'),
              o('Mitglied', 'Member', 'gray'),
              o('Ehrenmitglied', 'Honorary member', 'yellow'),
            ],
          },
          { ref: 'since', name: t('Mitglied seit', 'Member since'), type: 'date' },
          { ref: 'fee', name: t('Beitrag', 'Fee'), type: 'number', config: EURO },
          { ref: 'paid', name: t('Beitrag bezahlt', 'Fee paid'), type: 'checkbox' },
          { ref: 'email', name: t('E-Mail', 'Email'), type: 'email' },
          { ref: 'phone', name: t('Telefon', 'Phone'), type: 'phone' },
        ],
        views: [
          { name: t('Alle Mitglieder', 'All members'), type: 'table' },
          { name: t('Nach Rolle', 'By role'), type: 'board', groupBy: 'role' },
        ],
        rows: [
          row('Alex Beispiel', 'Alex Example', {
            role: 'Vorstand',
            since: d(-1500),
            fee: 60,
            paid: true,
            email: 'alex@example.com',
          }),
          row('Sam Muster', 'Sam Sample', {
            role: 'Trainer:in',
            since: d(-800),
            fee: 60,
            paid: true,
          }),
          row('Kim Probe', 'Kim Test', { role: 'Mitglied', since: d(-60), fee: 60, paid: false }),
        ],
      },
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
              o('Training', 'Practice', 'blue'),
              o('Sitzung', 'Meeting', 'purple'),
              o('Fest', 'Party', 'pink'),
              o('Turnier', 'Tournament', 'orange'),
            ],
          },
          { ref: 'place', name: t('Ort', 'Place'), type: 'text' },
        ],
        views: [
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          { name: t('Liste', 'List'), type: 'table', sorts: [{ ref: 'date', direction: 'asc' }] },
        ],
        rows: [
          row('Jahreshauptversammlung', 'Annual general meeting', {
            date: d(21),
            type: 'Sitzung',
            place: t('Vereinsheim', 'Clubhouse'),
          }),
          row('Sommerfest', 'Summer party', { date: d(45), type: 'Fest' }),
          row('Training', 'Practice', {
            date: d(2),
            type: 'Training',
            place: t('Sporthalle', 'Sports hall'),
          }),
        ],
      },
    ],
    content: (l) => [
      h(2, L(l, 'Mitglieder', 'Members')),
      dbBlock('members'),
      h(2, L(l, 'Termine', 'Events')),
      dbBlock('events'),
      meta(l),
    ],
  },
  {
    key: 'inventory',
    icon: '🗃️',
    category: 'organization',
    title: t('Inventar', 'Inventory'),
    description: t(
      'Gegenstände mit Ort, Menge, Wert, Kaufdatum und Garantie; Gesamtwert wird berechnet',
      'Items with location, quantity, value, purchase date and warranty; total value is calculated',
    ),
    databases: [
      {
        ref: 'items',
        title: t('Inventar', 'Inventory'),
        titleName: t('Gegenstand', 'Item'),
        properties: [
          {
            ref: 'cat',
            name: t('Kategorie', 'Category'),
            type: 'select',
            options: [
              o('Technik', 'Electronics', 'blue'),
              o('Möbel', 'Furniture', 'brown'),
              o('Werkzeug', 'Tools', 'orange'),
              o('Material', 'Supplies', 'gray'),
            ],
          },
          { ref: 'place', name: t('Ort', 'Location'), type: 'text' },
          { ref: 'qty', name: t('Menge', 'Quantity'), type: 'number' },
          { ref: 'price', name: t('Stückpreis', 'Unit price'), type: 'number', config: EURO },
          { ref: 'bought', name: t('Gekauft am', 'Purchased'), type: 'date' },
          { ref: 'warranty', name: t('Garantie bis', 'Warranty until'), type: 'date' },
          { ref: 'serial', name: t('Seriennummer', 'Serial number'), type: 'text' },
          { ref: 'receipt', name: t('Beleg', 'Receipt'), type: 'files' },
          {
            ref: 'total',
            name: t('Gesamtwert', 'Total value'),
            type: 'formula',
            formula: t(
              'prop("Menge") * prop("Stückpreis")',
              'prop("Quantity") * prop("Unit price")',
            ),
          },
        ],
        views: [
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'cat', direction: 'asc' }] },
          { name: t('Nach Kategorie', 'By category'), type: 'board', groupBy: 'cat' },
          { name: t('Karten', 'Cards'), type: 'gallery' },
        ],
        rows: [
          row('Laptop', 'Laptop', {
            cat: 'Technik',
            place: t('Büro', 'Office'),
            qty: 2,
            price: 999,
            bought: d(-200),
            warranty: d(530),
          }),
          row('Schreibtisch', 'Desk', {
            cat: 'Möbel',
            place: t('Büro', 'Office'),
            qty: 3,
            price: 250,
            bought: d(-400),
          }),
          row('Akkuschrauber', 'Cordless drill', {
            cat: 'Werkzeug',
            place: t('Keller', 'Basement'),
            qty: 1,
            price: 89,
            warranty: d(-10),
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('items'), meta(l)],
  },
  {
    key: 'trip',
    icon: '✈️',
    category: 'organization',
    title: t('Reiseplanung', 'Trip planner'),
    description: t(
      'Reiseablauf mit Buchungen und Kosten, dazu Packliste und wichtige Dokumente',
      'Itinerary with bookings and costs, plus packing list and important documents',
    ),
    databases: [
      {
        ref: 'plan',
        title: t('Reiseablauf', 'Itinerary'),
        titleName: t('Programmpunkt', 'Item'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'type',
            name: t('Art', 'Type'),
            type: 'select',
            options: [
              o('Anreise', 'Travel', 'blue'),
              o('Unterkunft', 'Stay', 'purple'),
              o('Ausflug', 'Activity', 'green'),
              o('Essen', 'Food', 'orange'),
            ],
          },
          { ref: 'place', name: t('Ort', 'Place'), type: 'text' },
          { ref: 'cost', name: t('Kosten', 'Cost'), type: 'number', config: EURO },
          { ref: 'booked', name: t('Gebucht', 'Booked'), type: 'checkbox' },
          { ref: 'link', name: t('Buchung', 'Booking'), type: 'url' },
        ],
        views: [
          { name: t('Ablauf', 'Plan'), type: 'table', sorts: [{ ref: 'date', direction: 'asc' }] },
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          { name: t('Nach Art', 'By type'), type: 'board', groupBy: 'type' },
        ],
        rows: [
          row('Zug nach Wien', 'Train to Vienna', {
            date: d(20),
            type: 'Anreise',
            cost: 89,
            booked: true,
          }),
          row('Hotel am Markt', 'Hotel by the market', {
            date: d(20, 24),
            type: 'Unterkunft',
            cost: 420,
            booked: true,
          }),
          row('Stadtrundgang', 'Walking tour', { date: d(21), type: 'Ausflug', cost: 15 }),
          row('Abendessen mit Freunden', 'Dinner with friends', { date: d(22), type: 'Essen' }),
        ],
      },
    ],
    content: (l) => [
      dbBlock('plan'),
      h(2, L(l, 'Packliste', 'Packing list')),
      todos(
        l === 'de'
          ? [
              'Ausweis oder Reisepass',
              'Ladekabel und Adapter',
              'Medikamente',
              'Kleidung für 5 Tage',
              'Kopfhörer',
            ]
          : [
              'ID or passport',
              'Chargers and adapter',
              'Medication',
              'Clothes for 5 days',
              'Headphones',
            ],
      ),
      h(2, L(l, 'Wichtige Infos', 'Important info')),
      bullets(
        l === 'de'
          ? ['Notfallnummer: 112', 'Adresse der Unterkunft: ', 'Buchungsnummern: ']
          : ['Emergency number: 112', 'Accommodation address: ', 'Booking numbers: '],
      ),
      meta(l),
    ],
  },
  {
    key: 'meal-plan',
    icon: '🥗',
    category: 'organization',
    title: t('Essensplan und Einkauf', 'Meal plan and groceries'),
    description: t(
      'Mahlzeiten für die Woche planen und die Einkaufsliste nach Abteilungen abhaken',
      'Plan meals for the week and tick off the grocery list by aisle',
    ),
    databases: [
      {
        ref: 'meals',
        title: t('Essensplan', 'Meal plan'),
        titleName: t('Gericht', 'Dish'),
        properties: [
          {
            ref: 'day',
            name: t('Tag', 'Day'),
            type: 'select',
            options: WEEK.map((x) => ({ name: x, color: 'default' as const })),
          },
          {
            ref: 'meal',
            name: t('Mahlzeit', 'Meal'),
            type: 'select',
            options: [
              o('Frühstück', 'Breakfast', 'yellow'),
              o('Mittag', 'Lunch', 'orange'),
              o('Abend', 'Dinner', 'purple'),
            ],
          },
          { ref: 'recipe', name: t('Rezept', 'Recipe'), type: 'url' },
        ],
        views: [{ name: t('Woche', 'Week'), type: 'board', groupBy: 'day' }],
        rows: [
          row('Gemüsepfanne', 'Vegetable stir-fry', { day: WEEK[0]!, meal: 'Abend' }),
          row('Linsensuppe', 'Lentil soup', { day: WEEK[1]!, meal: 'Mittag' }),
          row('Pfannkuchen', 'Pancakes', { day: WEEK[5]!, meal: 'Frühstück' }),
        ],
      },
      {
        ref: 'shopping',
        title: t('Einkaufsliste', 'Grocery list'),
        titleName: t('Artikel', 'Item'),
        properties: [
          { ref: 'qty', name: t('Menge', 'Amount'), type: 'text' },
          {
            ref: 'aisle',
            name: t('Abteilung', 'Aisle'),
            type: 'select',
            options: [
              o('Obst und Gemüse', 'Fruit and veg', 'green'),
              o('Kühlregal', 'Chilled', 'blue'),
              o('Vorrat', 'Pantry', 'brown'),
              o('Drogerie', 'Household', 'purple'),
            ],
          },
          { ref: 'bought', name: t('Gekauft', 'Bought'), type: 'checkbox' },
        ],
        views: [
          { name: t('Nach Abteilung', 'By aisle'), type: 'board', groupBy: 'aisle' },
          { name: t('Liste', 'List'), type: 'table' },
        ],
        rows: [
          row('Paprika', 'Peppers', { qty: '3', aisle: 'Obst und Gemüse' }),
          row('Rote Linsen', 'Red lentils', { qty: '500 g', aisle: 'Vorrat' }),
          row('Milch', 'Milk', { qty: '1 l', aisle: 'Kühlregal', bought: true }),
        ],
      },
    ],
    content: (l) => [
      h(2, L(l, 'Diese Woche', 'This week')),
      dbBlock('meals'),
      h(2, L(l, 'Einkaufen', 'Shopping')),
      dbBlock('shopping'),
      meta(l),
    ],
  },
  {
    key: 'contracts',
    icon: '📑',
    category: 'organization',
    title: t('Verträge und Abos', 'Contracts and subscriptions'),
    description: t(
      'Laufende Verträge mit monatlichen Kosten, Kündigungsfrist und Termin; Jahreskosten werden berechnet',
      'Running contracts with monthly cost, notice period and date; yearly cost is calculated',
    ),
    databases: [
      {
        ref: 'contracts',
        title: t('Verträge', 'Contracts'),
        titleName: t('Vertrag', 'Contract'),
        properties: [
          {
            ref: 'cat',
            name: t('Kategorie', 'Category'),
            type: 'select',
            options: [
              o('Wohnen', 'Home', 'brown'),
              o('Versicherung', 'Insurance', 'blue'),
              o('Abo', 'Subscription', 'purple'),
              o('Mobilität', 'Transport', 'green'),
            ],
          },
          { ref: 'monthly', name: t('Monatlich', 'Monthly'), type: 'number', config: EURO },
          { ref: 'notice', name: t('Kündigungsfrist', 'Notice period'), type: 'text' },
          { ref: 'cancel', name: t('Kündigen bis', 'Cancel by'), type: 'date' },
          {
            ref: 'renews',
            name: t('Verlängert sich automatisch', 'Auto-renews'),
            type: 'checkbox',
          },
          { ref: 'docs', name: t('Unterlagen', 'Documents'), type: 'files' },
          {
            ref: 'yearly',
            name: t('Jährlich', 'Yearly'),
            type: 'formula',
            formula: t('prop("Monatlich") * 12', 'prop("Monthly") * 12'),
          },
        ],
        views: [
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'monthly', direction: 'desc' }] },
          { name: t('Kündigungstermine', 'Cancel dates'), type: 'calendar', date: 'cancel' },
          { name: t('Nach Kategorie', 'By category'), type: 'board', groupBy: 'cat' },
        ],
        rows: [
          row('Strom', 'Electricity', {
            cat: 'Wohnen',
            monthly: 65,
            notice: t('6 Wochen', '6 weeks'),
            cancel: d(80),
            renews: true,
          }),
          row('Musik-Streaming', 'Music streaming', {
            cat: 'Abo',
            monthly: 10.99,
            notice: t('1 Monat', '1 month'),
            renews: true,
          }),
          row('Haftpflicht', 'Liability insurance', {
            cat: 'Versicherung',
            monthly: 5.5,
            notice: t('3 Monate', '3 months'),
            cancel: d(200),
            renews: true,
          }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '⏰',
        L(
          l,
          'Tipp: Am Datum "Kündigen bis" eine Erinnerung setzen, dann verpasst du keine Frist.',
          'Tip: set a reminder on the "Cancel by" date so you never miss a deadline.',
        ),
      ),
      dbBlock('contracts'),
      meta(l),
    ],
  },
  {
    key: 'contacts',
    icon: '📇',
    category: 'organization',
    title: t('Adressbuch', 'Address book'),
    description: t(
      'Kontakte mit Gruppe, Telefon, E-Mail, Adresse und Geburtstag',
      'Contacts with group, phone, email, address and birthday',
    ),
    databases: [
      {
        ref: 'people',
        title: t('Kontakte', 'Contacts'),
        titleName: t('Name', 'Name'),
        properties: [
          {
            ref: 'group',
            name: t('Gruppe', 'Group'),
            type: 'multi_select',
            options: [
              o('Familie', 'Family', 'red'),
              o('Freunde', 'Friends', 'green'),
              o('Arbeit', 'Work', 'blue'),
              o('Handwerk und Dienste', 'Services', 'orange'),
            ],
          },
          { ref: 'phone', name: t('Telefon', 'Phone'), type: 'phone' },
          { ref: 'email', name: t('E-Mail', 'Email'), type: 'email' },
          { ref: 'address', name: t('Adresse', 'Address'), type: 'text' },
          { ref: 'birthday', name: t('Geburtstag', 'Birthday'), type: 'date' },
        ],
        views: [
          { name: t('Alle', 'All'), type: 'table', sorts: [{ ref: 'group', direction: 'asc' }] },
          { name: t('Geburtstage', 'Birthdays'), type: 'calendar', date: 'birthday' },
          { name: t('Karten', 'Cards'), type: 'gallery' },
        ],
        rows: [
          row('Alex Beispiel', 'Alex Example', {
            group: 'Freunde',
            email: 'alex@example.com',
            birthday: d(12),
          }),
          row('Heizungsnotdienst', 'Heating emergency service', {
            group: 'Handwerk und Dienste',
            phone: '0000 000000',
          }),
        ],
      },
    ],
    content: (l) => [dbBlock('people'), meta(l)],
  },
  {
    key: 'shift-plan',
    icon: '🗓️',
    category: 'organization',
    title: t('Dienstplan', 'Shift schedule'),
    description: t(
      'Schichten und Dienste mit Person, Bereich und Datum; Kalender und Übersicht je Schicht',
      'Shifts and duties with person, area and date; calendar and overview per shift',
    ),
    databases: [
      {
        ref: 'shifts',
        title: t('Dienste', 'Shifts'),
        titleName: t('Dienst', 'Shift'),
        properties: [
          { ref: 'date', name: t('Datum', 'Date'), type: 'date' },
          {
            ref: 'shift',
            name: t('Schicht', 'Shift'),
            type: 'select',
            options: [
              o('Früh', 'Early', 'yellow'),
              o('Spät', 'Late', 'orange'),
              o('Nacht', 'Night', 'purple'),
              o('Bereitschaft', 'On call', 'gray'),
            ],
          },
          { ref: 'who', name: t('Wer', 'Who'), type: 'person' },
          {
            ref: 'area',
            name: t('Bereich', 'Area'),
            type: 'select',
            options: [
              o('Empfang', 'Reception', 'blue'),
              o('Lager', 'Warehouse', 'brown'),
              o('Kasse', 'Checkout', 'green'),
            ],
          },
          { ref: 'swap', name: t('Tausch gesucht', 'Swap wanted'), type: 'checkbox' },
        ],
        views: [
          { name: t('Kalender', 'Calendar'), type: 'calendar', date: 'date' },
          { name: t('Nach Schicht', 'By shift'), type: 'board', groupBy: 'shift' },
          { name: t('Liste', 'List'), type: 'table', sorts: [{ ref: 'date', direction: 'asc' }] },
        ],
        rows: [
          row('Empfang früh', 'Reception early', { date: d(1), shift: 'Früh', area: 'Empfang' }),
          row('Lager spät', 'Warehouse late', {
            date: d(1),
            shift: 'Spät',
            area: 'Lager',
            swap: true,
          }),
          row('Kasse früh', 'Checkout early', { date: d(2), shift: 'Früh', area: 'Kasse' }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '🔄',
        L(
          l,
          'Wer tauschen möchte, hakt "Tausch gesucht" an. Andere können sich dann melden.',
          'Want to swap? Tick "Swap wanted" and others can step in.',
        ),
      ),
      dbBlock('shifts'),
      meta(l),
    ],
  },
  {
    key: 'bookings',
    icon: '🔑',
    category: 'organization',
    title: t('Raum- und Gerätebuchung', 'Room and equipment booking'),
    description: t(
      'Räume, Fahrzeuge oder Geräte für einen Zeitraum reservieren; Belegung im Kalender',
      'Reserve rooms, vehicles or equipment for a period; occupancy in a calendar',
    ),
    databases: [
      {
        ref: 'bookings',
        title: t('Buchungen', 'Bookings'),
        titleName: t('Zweck', 'Purpose'),
        properties: [
          {
            ref: 'resource',
            name: t('Was', 'Resource'),
            type: 'select',
            options: [
              o('Besprechungsraum', 'Meeting room', 'blue'),
              o('Beamer', 'Projector', 'purple'),
              o('Dienstwagen', 'Company car', 'green'),
              o('Turnhalle', 'Gym', 'orange'),
            ],
          },
          { ref: 'when', name: t('Zeitraum', 'When'), type: 'date' },
          { ref: 'who', name: t('Gebucht von', 'Booked by'), type: 'created_by' },
          { ref: 'note', name: t('Hinweis', 'Note'), type: 'text' },
        ],
        views: [
          { name: t('Belegung', 'Occupancy'), type: 'calendar', date: 'when' },
          { name: t('Nach Ressource', 'By resource'), type: 'board', groupBy: 'resource' },
          { name: t('Liste', 'List'), type: 'table', sorts: [{ ref: 'when', direction: 'asc' }] },
        ],
        rows: [
          row('Teamtreffen', 'Team meeting', { resource: 'Besprechungsraum', when: d(1) }),
          row('Kundentermin', 'Customer visit', {
            resource: 'Dienstwagen',
            when: d(3, 4),
            note: t('Schlüssel am Empfang', 'Key at reception'),
          }),
          row('Elternabend', 'Parent evening', { resource: 'Beamer', when: d(6) }),
        ],
      },
    ],
    content: (l) => [
      callout(
        '📌',
        L(
          l,
          'Vor dem Buchen im Kalender schauen, ob der Zeitraum frei ist.',
          'Check the calendar before booking to see whether the slot is free.',
        ),
      ),
      dbBlock('bookings'),
      meta(l),
    ],
  },
];
