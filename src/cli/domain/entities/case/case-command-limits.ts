/** How long `walde case events --follow` waits after an answer before it asks again. */
export const CASE_FOLLOW_INTERVAL_MS = 3_000;

/** How many requests in a row may fail while following. The last one ends the command. */
export const CASE_FOLLOW_MAX_FAILURES = 5;

/** The most requests of one `walde case list`: a rare tag must not walk a year of cases. */
export const CASE_LIST_MAX_REQUESTS = 10;

/** How many cases `walde case list` prints without `--limit`. */
export const CASE_LIST_DEFAULT_LIMIT = 50;

/** The cases to ask for when a command counts those of a customer to the last page: the most one page of the platform holds. */
export const CASES_PER_REQUEST = 100;

/** The most cases `walde case list` prints, as many as one page of the platform holds. */
export const CASE_LIST_MAX_LIMIT = 100;

/** How many attempts of a step the table and the messages of `walde case step` name, the last ones. */
export const CASE_ATTEMPTS_SHOWN = 20;

/** The entries to ask for when a command reads a log or the attempts to the end: the most one page of the platform holds. */
export const CASE_RECORDS_PER_REQUEST = 200;
