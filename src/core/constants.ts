export const DAY = 86_400_000;
export const INTERVAL_DAYS = [1, 3, 7, 16, 35, 70] as const;
export const MODES = ['recall', 'discrimination', 'composition'] as const;
export const MAX_STAGE = 5;
export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 3;
export const MISSED_WRONG_TRIES = 3;
export const MISSED_HINTS = 4;
export const ASSISTED_RETURN_DAYS = 1;
export const RETEST_GAP = 2;
export const WARMUP_COUNT = 1;
// New ideas start in the middle: level 1 is where she lands after a miss.
export const INITIAL_DIFFICULTY = 2;
// Every second exercise is a hard one (clinical cases), the others follow her level.
export const CHALLENGE_EVERY = 2;
// An exercise seen this recently is answered from memory, not by reasoning.
export const FRESH_DAYS = 3;
export const MISS_SKIP_STREAK = 2;
export const DEMONSTRATION_COUNT = 2;
export const RECENT_CUE_WINDOW = 2;
export const SESSION_LENGTHS = [5, 10, 15] as const;
export const DEFAULT_SESSION_LENGTH = 10;
export const BACKUP_REMINDER_DAYS = 7;
