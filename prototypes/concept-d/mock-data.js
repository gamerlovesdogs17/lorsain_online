/* concept-d/mock-data.js — Canon Terena universe data for Concept D
   Player: Elena Marik, Labour AM for C006 · Aurel (P09), Reform Labour caucus
   48th National Assembly · Third Session · Republic of Terena */
'use strict';

/* ── Canonical parties (terena_parties.json) ── */
const PARTIES = [
  { id: 'labour',   name: 'Labour Party',       short: 'LAB', color: '#c94b4b', textColor: '#fff', light: '#fdecea', seats: 128 },
  { id: 'national', name: 'National Union',      short: 'NU',  color: '#496f9d', textColor: '#fff', light: '#e8edf5', seats: 110 },
  { id: 'civic',    name: 'Civic Reform Party',  short: 'CR',  color: '#d2a845', textColor: '#1a1a1e', light: '#fdf6e3', seats:  69 },
  { id: 'greens',   name: 'Green Alliance',      short: 'GRN', color: '#5e9c68', textColor: '#fff', light: '#ecf5ed', seats:  41 },
  { id: 'regional', name: 'Regional League',     short: 'RL',  color: '#8b7655', textColor: '#fff', light: '#f4f0eb', seats:  35 },
  { id: 'peoples',  name: "People's Movement",   short: 'PM',  color: '#86639a', textColor: '#fff', light: '#f2edf5', seats:  29 },
  { id: 'ind',      name: 'Independents',        short: 'IND', color: '#777777', textColor: '#fff', light: '#f0f0f0', seats:   8 },
];

/* ── Player character ── */
const PLAYER = {
  id: 'elena',
  name: 'Elena Marik',
  initials: 'EM',
  party: 'labour',
  caucus: 'Reform Labour',
  role: 'Assembly Member',
  constituency: 'C006 · Aurel',
  province: 'Aurel',
  provinceId: 'P09',
  districtId: 'C006',
  age: 38,
  termsServed: 2,
  isHuman: true,
  portraitUploaded: true,
};

/* ── Canonical provinces (terena_geography.json) — 21 divisions: FDV + P01–P20 ── */
const PROVINCES = [
  { id: 'FDV', name: 'Federal District of Valen', population: 1072532,  note: 'Capital enclave; seats fall in C020, C027, C028' },
  { id: 'P01', name: 'Solenne',    population: 3594086,  pluralityDistricts: ['C045','C046'] },
  { id: 'P02', name: 'Norval',     population: 4575411,  pluralityDistricts: ['C013','C014','C015'] },
  { id: 'P03', name: 'Varelia',    population: 6394176,  pluralityDistricts: ['C008','C009','C010','C011'] },
  { id: 'P04', name: 'Galar',      population: 5880075,  pluralityDistricts: ['C026','C032','C034'] },
  { id: 'P05', name: 'Southmark',  population: 9537810,  pluralityDistricts: ['C035','C037','C041','C042','C043','C044'] },
  { id: 'P06', name: 'Veyra',      population:  892614,  pluralityDistricts: ['C020'] },
  { id: 'P07', name: 'Rethvale',   population: 2122971,  pluralityDistricts: ['C017','C027'] },
  { id: 'P08', name: 'Eastbay',    population: 1574838,  pluralityDistricts: ['C028'] },
  { id: 'P09', name: 'Aurel',      population: 11888592, pluralityDistricts: ['C006','C007','C024','C025','C029','C030','C031','C033','C040'], playerProvince: true },
  { id: 'P10', name: 'Eastridge',  population: 3240802,  pluralityDistricts: ['C019','C022'] },
  { id: 'P11', name: 'Shorren',    population: 2346502,  pluralityDistricts: ['C021','C023'] },
  { id: 'P12', name: 'Darsen',     population: 7462371,  pluralityDistricts: ['C001','C002','C003','C004','C005','C012'] },
  { id: 'P13', name: 'Karsen',     population: 1349641,  pluralityDistricts: ['C018'] },
  { id: 'P14', name: 'Arven',      population:  674227,  note: 'No plurality district; contributes to C015, C019' },
  { id: 'P15', name: 'Lyrden',     population: 1624402,  pluralityDistricts: ['C016'] },
  { id: 'P16', name: 'Miren',      population: 3063209,  pluralityDistricts: ['C047','C048'] },
  { id: 'P17', name: 'Caldria',    population: 3577080,  pluralityDistricts: ['C036','C038','C039'] },
  { id: 'P18', name: 'Northmarch', population:  724675,  note: 'No plurality district; contributes to C001' },
  { id: 'P19', name: 'Kintal',     population:  278843,  note: 'No plurality district; contributes to C041' },
  { id: 'P20', name: 'Shuma',      population:  125143,  note: 'No plurality district; contributes to C044' },
];

/* ── Canonical STV electoral districts (terena_geography.json) — 48 districts C001–C048 ── */
const DISTRICTS = [
  { id:'C001', seats:9,  pluralityProvinceId:'P12', crossesBoundaries:true  },
  { id:'C002', seats:9,  pluralityProvinceId:'P12', crossesBoundaries:false },
  { id:'C003', seats:9,  pluralityProvinceId:'P12', crossesBoundaries:true  },
  { id:'C004', seats:8,  pluralityProvinceId:'P12', crossesBoundaries:true  },
  { id:'C005', seats:9,  pluralityProvinceId:'P12', crossesBoundaries:true  },
  { id:'C006', seats:9,  pluralityProvinceId:'P09', crossesBoundaries:false, playerDistrict:true  },
  { id:'C007', seats:8,  pluralityProvinceId:'P09', crossesBoundaries:true  },
  { id:'C008', seats:9,  pluralityProvinceId:'P03', crossesBoundaries:true  },
  { id:'C009', seats:9,  pluralityProvinceId:'P03', crossesBoundaries:true  },
  { id:'C010', seats:9,  pluralityProvinceId:'P03', crossesBoundaries:true  },
  { id:'C011', seats:8,  pluralityProvinceId:'P03', crossesBoundaries:true  },
  { id:'C012', seats:9,  pluralityProvinceId:'P12', crossesBoundaries:true  },
  { id:'C013', seats:9,  pluralityProvinceId:'P02', crossesBoundaries:true  },
  { id:'C014', seats:9,  pluralityProvinceId:'P02', crossesBoundaries:true  },
  { id:'C015', seats:9,  pluralityProvinceId:'P02', crossesBoundaries:true  },
  { id:'C016', seats:9,  pluralityProvinceId:'P15', crossesBoundaries:true  },
  { id:'C017', seats:9,  pluralityProvinceId:'P07', crossesBoundaries:true  },
  { id:'C018', seats:9,  pluralityProvinceId:'P13', crossesBoundaries:true  },
  { id:'C019', seats:8,  pluralityProvinceId:'P10', crossesBoundaries:true  },
  { id:'C020', seats:9,  pluralityProvinceId:'P06', crossesBoundaries:true  },
  { id:'C021', seats:9,  pluralityProvinceId:'P11', crossesBoundaries:true  },
  { id:'C022', seats:8,  pluralityProvinceId:'P10', crossesBoundaries:true  },
  { id:'C023', seats:8,  pluralityProvinceId:'P11', crossesBoundaries:true  },
  { id:'C024', seats:9,  pluralityProvinceId:'P09', crossesBoundaries:true  },
  { id:'C025', seats:9,  pluralityProvinceId:'P09', crossesBoundaries:true  },
  { id:'C026', seats:8,  pluralityProvinceId:'P04', crossesBoundaries:false },
  { id:'C027', seats:9,  pluralityProvinceId:'P07', crossesBoundaries:true  },
  { id:'C028', seats:9,  pluralityProvinceId:'P08', crossesBoundaries:true  },
  { id:'C029', seats:9,  pluralityProvinceId:'P09', crossesBoundaries:false },
  { id:'C030', seats:9,  pluralityProvinceId:'P09', crossesBoundaries:false },
  { id:'C031', seats:9,  pluralityProvinceId:'P09', crossesBoundaries:false },
  { id:'C032', seats:9,  pluralityProvinceId:'P04', crossesBoundaries:true  },
  { id:'C033', seats:8,  pluralityProvinceId:'P09', crossesBoundaries:true  },
  { id:'C034', seats:9,  pluralityProvinceId:'P04', crossesBoundaries:false },
  { id:'C035', seats:8,  pluralityProvinceId:'P05', crossesBoundaries:true  },
  { id:'C036', seats:8,  pluralityProvinceId:'P17', crossesBoundaries:true  },
  { id:'C037', seats:9,  pluralityProvinceId:'P05', crossesBoundaries:false },
  { id:'C038', seats:7,  pluralityProvinceId:'P17', crossesBoundaries:false },
  { id:'C039', seats:7,  pluralityProvinceId:'P17', crossesBoundaries:true  },
  { id:'C040', seats:7,  pluralityProvinceId:'P09', crossesBoundaries:true  },
  { id:'C041', seats:10, pluralityProvinceId:'P05', crossesBoundaries:true  },
  { id:'C042', seats:10, pluralityProvinceId:'P05', crossesBoundaries:false },
  { id:'C043', seats:10, pluralityProvinceId:'P05', crossesBoundaries:false },
  { id:'C044', seats:10, pluralityProvinceId:'P05', crossesBoundaries:true  },
  { id:'C045', seats:10, pluralityProvinceId:'P01', crossesBoundaries:true  },
  { id:'C046', seats:9,  pluralityProvinceId:'P01', crossesBoundaries:false },
  { id:'C047', seats:8,  pluralityProvinceId:'P16', crossesBoundaries:false },
  { id:'C048', seats:9,  pluralityProvinceId:'P16', crossesBoundaries:false },
];

/* ── Politicians ── */
const POLITICIANS = [
  /* Labour */
  { id: 'elena',   name: 'Elena Marik',      party: 'labour',   role: 'AM, C006 · Aurel',           initials: 'EM', isPlayer: true,  age: 38, caucus: 'Reform Labour' },
  { id: 'oskar',   name: 'Oskar Veln',        party: 'labour',   role: 'Party Leader / Pres. Candidate', initials: 'OV', isPlayer: false, age: 55, caucus: 'Labour Mainstream' },
  { id: 'renata',  name: 'Renata Orloff',     party: 'labour',   role: 'Chief Whip',                 initials: 'RO', isPlayer: false, age: 44, caucus: 'Labour Mainstream' },
  { id: 'asha',    name: 'Asha Brennan',      party: 'labour',   role: 'Shadow Finance',             initials: 'AB', isPlayer: false, age: 47, caucus: 'Reform Labour' },
  { id: 'piotr',   name: 'Piotr Holm',        party: 'labour',   role: 'AM, Valen East',             initials: 'PH', isPlayer: false, age: 51, caucus: 'Reform Labour' },
  /* National Union */
  { id: 'daren',   name: 'Daren Halcott',     party: 'national', role: 'Opposition Leader',          initials: 'DH', isPlayer: false, age: 57 },
  { id: 'sofia',   name: 'Sofía Reyne',       party: 'national', role: 'Deputy NU Leader',           initials: 'SR', isPlayer: false, age: 52 },
  /* Civic Reform */
  { id: 'delia',   name: 'Delia Vasant',      party: 'civic',    role: 'AM, Vethmark Central',       initials: 'DV', isPlayer: false, age: 41 },
  { id: 'hector',  name: 'Hector Vane',       party: 'civic',    role: 'CR Chief Whip',              initials: 'HV', isPlayer: false, age: 49 },
  /* Green Alliance */
  { id: 'lena',    name: 'Lena Fors',         party: 'greens',   role: 'GRN Spokeswoman',            initials: 'LF', isPlayer: false, age: 39 },
  /* Regional League */
  { id: 'tobias',  name: 'Tobias Wren',       party: 'regional', role: 'RL Bloc Lead',               initials: 'TW', isPlayer: false, age: 45 },
  /* People's Movement */
  { id: 'carrick', name: 'Carrick Dune',      party: 'peoples',  role: "People's Advocate",          initials: 'CD', isPlayer: false, age: 63 },
];

/* ── Assembly state ── */
const ASSEMBLY = {
  speaker: { name: 'Lord Emmett Grayne', role: 'Speaker of the Assembly', initials: 'EG' },
  session: 'Third Session, 48th Assembly',
  capital: 'Valen',
  totalSeats: 420,
  majorityThreshold: 211,
  nextSitting: 'Tuesday, 14 January',
  currentBusiness: 'National Infrastructure Renewal Bill — Second Reading',
  billsActive: 14,
  billsCommittee: 7,
  recentVotes: [
    { title: 'Emergency Housing Amendment',     result: 'passed', for: 231, against: 178, abstain: 11 },
    { title: 'Tariff Reduction (Schedule 3)',   result: 'failed', for: 159, against: 243, abstain: 18 },
    { title: 'Constituency Boundary Review',    result: 'passed', for: 214, against: 189, abstain: 17 },
  ],
  calendar: [
    { date: 'Tue 14 Jan', type: 'vote',   title: 'Infrastructure Renewal Bill — 2nd Reading Vote' },
    { date: 'Wed 15 Jan', type: 'debate', title: 'Education Funding (Supplementary Estimate)' },
    { date: 'Thu 16 Jan', type: 'questions', title: 'Assembly Questions to Ministers' },
    { date: 'Mon 20 Jan', type: 'debate', title: 'Trade Agreement (Velmoor Accord) — Ratification' },
  ],
};

/* ── Current bill ── */
const BILL = {
  id: 'B-0247',
  title: 'National Infrastructure Renewal Act',
  shortTitle: 'Infrastructure Renewal',
  sponsor: 'oskar',
  status: 'Second Reading',
  stage: 2,
  totalStages: 5,
  stages: ['Introduction', 'First Reading', 'Second Reading', 'Committee', 'Third Reading'],
  summary: 'Authorises ₮14.8 billion in targeted expenditure for transport networks, energy grid renewal, and nationwide broadband expansion. Includes devolved infrastructure grants for regional assemblies and a new \'green infrastructure\' amendment under negotiation.',
  amendments: 7,
  lastAction: 'Referred to Infrastructure Committee, 8 January',
  partyPositions: [
    { party: 'labour',   position: 'support',  whipLine: 'Mandatory Aye', estimatedVotes: 118, range: [112, 124] },
    { party: 'national', position: 'oppose',   whipLine: 'Three-Line Oppose', estimatedVotes: 104, range: [98, 110] },
    { party: 'civic',    position: 'mixed',    whipLine: 'Free Vote (leaning oppose)', estimatedVotes: 32, range: [24, 42] },
    { party: 'greens',   position: 'support',  whipLine: 'Likely Aye', estimatedVotes: 38, range: [36, 41] },
    { party: 'regional', position: 'mixed',    whipLine: 'Negotiating (amendment deal)', estimatedVotes: 18, range: [10, 28] },
    { party: 'peoples',  position: 'support',  whipLine: 'Likely Aye', estimatedVotes: 26, range: [23, 29] },
    { party: 'ind',      position: 'mixed',    whipLine: 'Unknown', estimatedVotes: 4, range: [2, 6] },
  ],
};

/* ── Player's pending actions (multiplayer inbox) ── */
const PENDING_ACTIONS = [
  {
    id: 'a1',
    type: 'whip',
    priority: 'urgent',
    title: 'Infrastructure Bill — Whip Vote',
    summary: 'Chief Whip Renata Orloff has issued a three-line whip for Tuesday\'s second reading. Reform Labour caucus is in conference over the \'green infrastructure\' amendment. Your position: Likely Aye.',
    from: 'renata',
    deadline: 'Tue 14 Jan, 14:00',
    whipEstimate: 'Likely Aye',
    choices: ['Vote Aye', 'Abstain', 'Rebel — Vote Nay'],
  },
  {
    id: 'a2',
    type: 'message',
    priority: 'high',
    title: 'DM from Delia Vasant (CR)',
    summary: '"Elena — I know you\'re under whip pressure, but CR can deliver 18 votes for the bill IF the green infrastructure amendment is tabled before Tuesday. Can we talk? I think there\'s a deal here." — Delia Vasant, Civic Reform, Vethmark Central.',
    from: 'delia',
    received: '11 Jan, 09:14',
    choices: ['Reply & Negotiate', 'Forward to Whip', 'Decline'],
  },
  {
    id: 'a3',
    type: 'endorsement',
    priority: 'normal',
    title: 'Endorsement Request — Aurel Workers\' Union',
    summary: 'The Aurel Workers\' Union (4,200 members, historically Labour) is requesting your endorsement of their wage-protection motion ahead of the February council elections. ⚠ Endorsing may conflict with the \'fiscal restraint\' line from Shadow Finance.',
    from: null,
    deadline: 'Fri 17 Jan',
    choices: ['Endorse', 'Decline', 'Request Meeting'],
  },
  {
    id: 'a4',
    type: 'campaign',
    priority: 'normal',
    title: 'Campaign Stop — Aurel District',
    summary: 'Scheduled canvass in C007 · Aurel (Thursday, 10:00–13:00). Lena Fors (GRN) is also canvassing that morning. Turnout in C007 last cycle was -8pp. Opportunity to build coalition support.',
    from: null,
    deadline: 'Thu 16 Jan, 10:00',
    choices: ['Confirm Attendance', 'Delegate to Staff', 'Reschedule'],
  },
];

/* ── Relationships ── */
const RELATIONSHIPS = [
  { with: 'renata',  type: 'party-superior', strength: 62, label: 'Chief Whip — pressure source', trend: 'neutral' },
  { with: 'asha',    type: 'ally',           strength: 84, label: 'Reform Labour ally',           trend: 'up'      },
  { with: 'piotr',   type: 'ally',           strength: 71, label: 'Caucus colleague',              trend: 'up'      },
  { with: 'delia',   type: 'opportunity',    strength: 38, label: 'Potential deal partner',        trend: 'up'      },
  { with: 'lena',    type: 'neutral',        strength: 29, label: 'Green overlap — canvassing',    trend: 'neutral' },
  { with: 'tobias',  type: 'wary',           strength: 14, label: 'RL swing vote risk',            trend: 'down'    },
  { with: 'carrick', type: 'wary',           strength: 20, label: 'PM bloc — unpredictable',       trend: 'neutral' },
];

/* ── Election projections ── */
const ELECTION = {
  name: 'Terena General Election',
  date: '14 March',
  daysUntil: 93,
  projections: [
    { party: 'labour',   current: 128, projected: 118, range: [108, 130], change: -10 },
    { party: 'national', current: 110, projected: 105, range: [ 94, 115], change:  -5 },
    { party: 'civic',    current:  69, projected:  84, range: [ 72,  96], change: +15 },
    { party: 'greens',   current:  41, projected:  43, range: [ 38,  48], change:  +2 },
    { party: 'regional', current:  35, projected:  38, range: [ 31,  44], change:  +3 },
    { party: 'peoples',  current:  29, projected:  24, range: [ 18,  30], change:  -5 },
    { party: 'ind',      current:   8, projected:   8, range: [  5,  11], change:   0 },
  ],
  recentPolls: [
    { date: '8 Jan',  lab: 32, nu: 24, cr: 21, grn: 10, rl: 8, pm: 5 },
    { date: '1 Jan',  lab: 33, nu: 24, cr: 20, grn: 10, rl: 8, pm: 5 },
    { date: '20 Dec', lab: 34, nu: 25, cr: 19, grn: 10, rl: 7, pm: 5 },
    { date: '10 Dec', lab: 35, nu: 25, cr: 18, grn: 10, rl: 7, pm: 5 },
  ],
  keySeats: [
    { name: 'C020 · Veyra',    incumbent: 'regional', trending: 'civic',    margin: '1.2pp', watch: true  },
    { name: 'C007 · Aurel',    incumbent: 'labour',   trending: 'national', margin: '4.1pp', watch: false },
    { name: 'C027 · Rethvale', incumbent: 'national', trending: 'civic',    margin: '0.9pp', watch: true  },
    { name: 'C018 · Karsen',   incumbent: 'labour',   trending: 'greens',   margin: '2.8pp', watch: true  },
    { name: 'C036 · Caldria',  incumbent: 'civic',    trending: 'national', margin: '1.1pp', watch: true  },
    { name: 'C028 · Eastbay',  incumbent: 'regional', trending: 'labour',   margin: '3.4pp', watch: false },
  ],
};

/* ── Party structure — Labour ── */
const PARTY_STRUCTURE = {
  party: 'labour',
  leader: 'oskar',
  deputy: 'asha',
  whip: 'renata',
  caucuses: [
    {
      name: 'Labour Mainstream',
      seats: 82,
      lead: 'oskar',
      members: ['oskar', 'renata'],
      description: 'Central tendency; supports party leader unconditionally.',
    },
    {
      name: 'Reform Labour',
      seats: 46,
      lead: 'asha',
      members: ['asha', 'elena', 'piotr'],
      description: 'Reformist wing; green-left orientation; willing to negotiate cross-party amendments.',
      playerCaucus: true,
    },
  ],
  committees: [
    { name: 'Infrastructure & Transport', chair: 'piotr',  members: ['elena', 'tobias', 'hector'] },
    { name: 'Finance & Treasury',         chair: 'asha',   members: ['daren', 'sofia'] },
    { name: 'Environment',                chair: 'lena',   members: ['elena', 'carrick'] },
  ],
};

/* ── Messages ── */
const MESSAGES = [
  {
    id: 'm1',
    thread: 'Infrastructure Bill — Amendment Deal',
    from: 'delia',
    fromName: 'Delia Vasant',
    fromParty: 'civic',
    timestamp: '11 Jan, 09:14',
    unread: true,
    urgent: false,
    preview: 'Elena — I know you\'re under whip pressure…',
    messages: [
      { from: 'delia', time: '09:14', text: "Elena — I know you're under whip pressure, but CR can deliver 18 votes for the bill IF the green infrastructure amendment is tabled before Tuesday. I've talked to Hector and he's on board. Can we talk before the week's out? There's a deal here." },
      { from: 'elena', time: '10:02', text: "Delia — I appreciate you reaching out. The Reform Labour caucus has been pushing for exactly that amendment. Let me check with Asha and the whip's office. What's your firm deadline for tabling?" },
      { from: 'delia', time: '10:38', text: "Monday noon at the latest, ideally. If it's tabled before the sitting bell, we can instruct our people. Some of ours are on the fence regardless — this gives me cover to whip harder. Don't leave it too long." },
    ],
  },
  {
    id: 'm2',
    thread: 'Three-Line Whip: Infrastructure Bill',
    from: 'renata',
    fromName: 'Renata Orloff (Chief Whip)',
    fromParty: 'labour',
    timestamp: '10 Jan, 17:55',
    unread: false,
    urgent: true,
    preview: 'All Labour AMs: mandatory attendance and vote required…',
    messages: [
      { from: 'renata', time: '17:55', text: "All Labour AMs: mandatory attendance and Aye vote required for Tuesday 14 January, National Infrastructure Renewal Bill, Second Reading. This is a THREE-LINE WHIP. Exceptions require written authorisation from this office by Sunday 17:00. Do not approach press without speaking to me first." },
      { from: 'renata', time: '18:12', text: "Addendum: I am aware of the Reform Labour caucus position on the green amendment. That conversation is ongoing at leadership level. Your job on Tuesday is to vote Aye. Full stop. We can discuss the amendment at Wednesday's caucus meeting." },
    ],
  },
  {
    id: 'm3',
    thread: 'Aurel East Campaign Stop — logistics',
    from: null,
    fromName: 'Campaign Office',
    fromParty: 'labour',
    timestamp: '9 Jan, 11:30',
    unread: false,
    urgent: false,
    preview: 'Door-knocking route and briefing pack attached…',
    messages: [
      { from: 'campaign', time: '11:30', text: "Elena — your canvass brief for Thursday C007 · Aurel is attached. Local priority issues: hospital waiting lists (#1), bus route cuts, housing. Note that Lena Fors (GRN) is working C007 that morning. Avoid direct confrontation; consider joint message on Infrastructure Bill if asked by press." },
    ],
  },
  {
    id: 'm4',
    thread: 'Press enquiry — Reform Labour split rumours',
    from: null,
    fromName: 'Terena Tribune (press)',
    fromParty: null,
    timestamp: '11 Jan, 11:48',
    unread: true,
    urgent: false,
    preview: 'Could you comment on reports of a rift between Reform Labour…',
    messages: [
      { from: 'press', time: '11:48', text: "Ms. Marik — the Tribune is running a story on tensions between the Reform Labour caucus and party leadership over the Infrastructure Bill. Could you confirm whether Reform Labour will back the whip line, and whether negotiations with Civic Reform over a green amendment have the leader's support? Deadline 15:00 today." },
    ],
  },
];

/* ── Helpers ── */
function getParty(id)      { return PARTIES.find(p => p.id === id); }
function getPolitician(id) { return POLITICIANS.find(p => p.id === id); }
function partyFor(polId)   { const pol = getPolitician(polId); return pol ? getParty(pol.party) : null; }
