export interface User {
  id: number;
  name: string;
  password: string;
  role: string;
  description: string;
}

export interface WordEntry {
  id: number;
  language: string;
  pos: string;
  word: string;
  meaning: string;
  learned: boolean;
  kundoku: string;
  ondoku: string;
  pronunciation: string;
  example: string;
}

/** Spring PagedModel envelope. `page` is 0-based. */
export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface WordInput {
  language: string;
  pos: string;
  word: string;
  meaning: string;
  learned: boolean;
  kundoku: string;
  ondoku: string;
  pronunciation: string;
  example: string;
}

export interface SharedFolder {
  id: {
    userId: number;
    folderId: number;
  };
  user: User;
  wordFolder: WordFolder;
  createDate: string;
  likes: number;
}

export interface WordbookClientProps {
  authToken: string;
  userId: string;
}

export interface WordFolder {
  id: number;
  user: User;
  name: string;
  /** Language being studied, e.g. "japanese". */
  language: string;
  /** ISO 639-1 code of the language the meanings are written in, e.g. "ko". */
  meaningLanguage: string;
}

export interface CreateSentencesPageProps {
  authToken: string | undefined | null;
  userId: string | undefined | null;
  wordId: string | undefined | null;
  word: string | undefined | null;
}

export interface ViewSentencesPageProps {
  authToken: string | undefined | null;
  userId: string | undefined | null;
  wordId: string | undefined | null;
}

export interface SentenceResponse {
  id: number;
  word: WordEntry;
  user: User;
  sentence: String;
  style: String;
  meaning: String;
}

/** The word fields the subtitle and review endpoints send. */
export type SubtitleWord = Omit<WordEntry, "example">;

/** Where a subtitle line comes from. The nullable fields really are missing at times. */
export interface Scene {
  id: number;
  subtitle: string;
  translation: string | null;
  /** The word as it appears in the line; only set on a review card's scenes. */
  surface?: string | null;
  workTitle: string;
  platform: string | null;
  videoId: string | null;
  season: number | null;
  episode: number | null;
  startMs: number | null;
  endMs: number | null;
}

export interface LinkedWord {
  surface: string | null;
  word: SubtitleWord;
}

export interface OriginalSentence extends Omit<Scene, "surface"> {
  language: string;
  createdAt: string;
  words: LinkedWord[];
}

export interface ReviewRules {
  intervalsSeconds: number[];
  easy: number;
  normal: number;
  hard: number;
}

export type ReviewFolder = Pick<WordFolder, "id" | "name" | "language">;

export interface SessionCard {
  word: SubtitleWord;
  step: number | null;
  nextReviewAt: string | null;
  sentences: Scene[];
}

export interface ReviewSession {
  serverTime: string;
  rules: ReviewRules;
  folder: ReviewFolder | null;
  dailyNewWords: number;
  newWordsStudiedToday: number;
  dueCount: number;
  reviews: SessionCard[];
  newWords: SessionCard[];
}

export interface ReviewSettings {
  dailyNewWords: number;
  folderId: number | null;
}
