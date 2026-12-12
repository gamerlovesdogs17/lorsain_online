/* shared/mock-data.js — Terena universe mock data for Lorsain Online prototypes */
'use strict';

const PARTIES = [
  { id: 'labour',   name: 'Labour',           short: 'LAB', color: '#c0392b', textColor: '#fff', light: '#fdecea', seats: 112 },
  { id: 'civic',    name: 'Civic Reform',      short: 'CR',  color: '#2471a3', textColor: '#fff', light: '#e8f4fc', seats:  98 },
  { id: 'national', name: 'National Union',    short: 'NU',  color: '#1a237e', textColor: '#fff', light: '#e8eaf6', seats:  87 },
  { id: 'regional', name: 'Regional League',   short: 'RL',  color: '#d35400', textColor: '#fff', light: '#fef3e9', seats:  54 },
  { id: 'greens',   name: 'Greens',            short: 'GR',  color: '#1e8449', textColor: '#fff', light: '#e8f8f0', seats:  42 },
  { id: 'peoples',  name: "People's Movement", short: 'PM',  color: '#7d3c98', textColor: '#fff', light: '#f4ecfa', seats:  27 },
];

const POLITICIANS = [
  { id: 'p1',  name: 'Mira Voss',      party: 'labour',   role: 'President',              initials: 'MV', isPlayer: true,  age: 48, region: 'Caldenmoor',  approval: 54, influence: 82, loyalty: 71 },
  { id: 'p2',  name: 'Daren Halcott',  party: 'civic',    role: 'Leader of Opposition',  initials: 'DH', isPlayer: false, age: 55, region: 'Stenvale',    approval: 41, influence: 76, loyalty: 88 },
  { id: 'p3',  name: 'Sofía Reyne',    party: 'national', role: 'Deputy Party Leader',   initials: 'SR', isPlayer: false, age: 51, region: 'Ashmore',     approval: 38, influence: 64, loyalty: 79 },
  { id: 'p4',  name: 'Tobias Wren',    party: 'regional', role: 'Regional Bloc Lead',    initials: 'TW', isPlayer: false, age: 44, region: 'Vethmark',    approval: 47, influence: 58, loyalty: 65 },
  { id: 'p5',  name: 'Lena Fors',      party: 'greens',   role: 'Greens Spokesperson',   initials: 'LF', isPlayer: false, age: 39, region: 'Dunhollow',   approval: 49, influence: 51, loyalty: 83 },
  { id: 'p6',  name: 'Carrick Dune',   party: 'peoples',  role: "People's Advocate",     initials: 'CD', isPlayer: false, age: 62, region: 'Westmere',    approval: 33, influence: 42, loyalty: 90 },
  { id: 'p7',  name: 'Asha Brennan',   party: 'labour',   role: 'Minister of Finance',   initials: 'AB', isPlayer: false, age: 46, region: 'Caldenmoor',  approval: 51, influence: 67, loyalty: 74 },
  { id: 'p8',  name: 'Piotr Kallas',   party: 'civic',    role: 'Shadow Chancellor',     initials: 'PK', isPlayer: false, age: 50, region: 'Stenvale',    approval: 44, influence: 59, loyalty: 82 },
  { id: 'p9',  name: 'Renata Orloff',  party: 'labour',   role: 'Chief Whip',            initials: 'RO', isPlayer: false, age: 42, region: 'Caldenmoor',  approval: 48, influence: 55, loyalty: 91 },
  { id: 'p10', name: 'Hector Vane',    party: 'national', role: 'Foreign Affairs Lead',  initials: 'HV', isPlayer: false, age: 58, region: 'Ashmore',     approval: 36, influence: 61, loyalty: 77 },
];

const ASSEMBLY = {
  speaker: { name: 'Lord Emmett Grayne', role: 'Speaker of the Assembly', initials: 'EG', party: null },
  session: 'Third Session, 48th Assembly',
  nextSitting: 'Tuesday, 14 January',
  billsActive: 14,
  billsCommittee: 7,
  recentVotes: [
    { title: 'Emergency Housing Amendment',    result: 'passed', for: 231, against: 178, abstain: 11 },
    { title: 'Tariff Reduction (Schedule 3)',  result: 'failed', for: 159, against: 243, abstain: 18 },
    { title: 'Constituency Boundary Review',   result: 'passed', for: 214, against: 189, abstain: 17 },
  ],
  events: [
    { date: 'Tue 14 Jan', type: 'vote',   title: 'Infrastructure Renewal Act — 2nd Reading Vote' },
    { date: 'Wed 15 Jan', type: 'debate', title: 'Education Funding (Supplementary Estimate)' },
    { date: 'Thu 16 Jan', type: 'debate', title: 'Assembly Questions to Ministers' },
    { date: 'Mon 20 Jan', type: 'debate', title: 'Trade Agreement (Velmoor Accord) — Ratification' },
  ],
};

const BILL = {
  id: 'B-0247',
  title: 'National Infrastructure Renewal Act',
  shortTitle: 'Infrastructure Renewal',
  sponsor: 'p1',
  coSponsors: ['p7'],
  status: 'Second Reading',
  stage: 2,
  totalStages: 5,
  stages: ['Introduction', 'First Reading', 'Second Reading', 'Committee', 'Third Reading'],
  summary: 'Authorises £12.4 billion in targeted expenditure for transport networks, energy grid renewal, and nationwide broadband expansion across Terena. Includes devolved infrastructure grants for regional assemblies.',
  for: 198, against: 162, abstain: 18,
  amendments: 7,
  lastAction: 'Referred to Infrastructure Committee, 8 January',
  partyPositions: [
    { party: 'labour',   position: 'support',  votes: 108 },
    { party: 'civic',    position: 'oppose',   votes: 90  },
    { party: 'national', position: 'oppose',   votes: 72  },
    { party: 'regional', position: 'mixed',    votes: 44  },
    { party: 'greens',   position: 'support',  votes: 38  },
    { party: 'peoples',  position: 'support',  votes: 24  },
  ],
};

const ELECTION = {
  name: 'Terena General Election',
  date: '14 March',
  daysUntil: 93,
  totalSeats: 420,
  majorityThreshold: 211,
  projections: [
    { party: 'labour',   projected: 108, current: 112, change: -4,  margin: 12 },
    { party: 'civic',    projected: 118, current:  98, change: +20, margin: 15 },
    { party: 'national', projected:  79, current:  87, change:  -8, margin: 18 },
    { party: 'regional', projected:  61, current:  54, change:  +7, margin: 22 },
    { party: 'greens',   projected:  38, current:  42, change:  -4, margin:  8 },
    { party: 'peoples',  projected:  16, current:  27, change: -11, margin:  6 },
  ],
  recentPolls: [
    { date: '8 Jan',  lab: 31, cr: 34, nu: 21, rl: 8,  gr: 5, pm: 1 },
    { date: '1 Jan',  lab: 32, cr: 33, nu: 21, rl: 7,  gr: 6, pm: 1 },
    { date: '20 Dec', lab: 33, cr: 31, nu: 22, rl: 8,  gr: 5, pm: 1 },
    { date: '10 Dec', lab: 34, cr: 30, nu: 23, rl: 7,  gr: 5, pm: 1 },
  ],
  keySeats: [
    { name: 'Vethmark Central', incumbent: 'regional', margin: 1.2, trending: 'civic' },
    { name: 'Dunhollow West',   incumbent: 'labour',   margin: 2.8, trending: 'greens' },
    { name: 'Ashmore Harbour',  incumbent: 'national', margin: 0.9, trending: 'civic' },
    { name: 'Caldenmoor South', incumbent: 'labour',   margin: 3.4, trending: 'labour' },
    { name: 'Stenvale Moor',    incumbent: 'civic',    margin: 1.1, trending: 'national' },
  ],
};

// Relationships for profile view
const RELATIONSHIPS = [
  { from: 'p1', to: 'p2', type: 'rival',    strength: -72, label: 'Opposition Leader' },
  { from: 'p1', to: 'p7', type: 'ally',     strength:  88, label: 'Cabinet Ally' },
  { from: 'p1', to: 'p5', type: 'neutral',  strength:  12, label: 'Potential Coalition' },
  { from: 'p1', to: 'p4', type: 'wary',     strength: -18, label: 'Swing Vote Risk' },
  { from: 'p1', to: 'p9', type: 'ally',     strength:  79, label: 'Party Manager' },
  { from: 'p1', to: 'p3', type: 'rival',    strength: -55, label: 'Policy Adversary' },
];

// Helper utilities
function getParty(id)      { return PARTIES.find(p => p.id === id); }
function getPolitician(id) { return POLITICIANS.find(p => p.id === id); }
function partyFor(polId)   { const pol = getPolitician(polId); return pol ? getParty(pol.party) : null; }
