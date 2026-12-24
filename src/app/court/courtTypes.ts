export type CourtSeat = {
  seatIndex: number;
  seatTitle: string;
  chief: boolean;
  occupied: boolean;
  holderName: string | null;
  holderAvatarUrl?: string | null;
  holderIdentity: string | null;
  party: string | null;
  termEnds: string | null;
  appointedDate: string | null;
  legalPhilosophy: string | null;
  vacancyReason: string | null;
};

export type CourtNomination = {
  id: string;
  seatIndex: number;
  nomineeName: string;
  nomineeAvatarUrl?: string | null;
  party: string;
  status: string;
  openedTurn: number;
  openedDate: string;
  closesTurn: number;
  closesDate: string;
  ballots: Record<string, { vote: string; seats: number; castTurn: number }>;
};

export type CourtCase = {
  id: string;
  title: string;
  kind: string;
  ground: string;
  challengedType: string;
  challengedId?: string;
  filedBy: string;
  question: string;
  status: string;
  openedTurn: number;
  openedDate: string;
  votes: Record<string, { justiceIdentity: string; vote: string; castTurn: number }>;
  outcome?: { decision: string; binding: boolean; reason: string };
  decision?: string;
  decidedTurn?: number;
  decidedDate?: string;
};

export type CourtHistoryEntry = {
  id: string;
  kind: string;
  summary: string;
  turn: number;
  date: string;
  seatIndex?: number;
};

export type CourtReadModel = {
  seats: CourtSeat[];
  vacancies: number;
  nominations: CourtNomination[];
  cases: CourtCase[];
  history: CourtHistoryEntry[];
};

export type CourtRoles = {
  president: boolean;
  assembly: boolean;
  justice: boolean;
  citizen: boolean;
};

export type CourtPost = (
  key: string,
  body: Record<string, unknown>,
  success: string
) => Promise<void>;
