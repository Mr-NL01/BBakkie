// Card points per round: all tricks plus the 10 for the last trick.
// Sans has no trump jack (20) and nine (14), hence the lower total.
export const ROUND_TOTAL = {
  normal: 162,
  sans: 130,
};

// Taking every trick ("pit") is worth this on top of the round total.
export const PIT_BONUS = 100;

// Klopjes (student rules): roem knocked during the round, any number of
// times per team. 40 and 70 are entered as 20+20 and 20+50.
export const ROEM_VALUES = [20, 50];

export const TRUMPS = ["clubs", "hearts", "spades", "diamonds", "sans"];

// Every round has a bid. It decides nat (card points below the bid) but is
// never added to the score.
export const BID_OPTIONS = [70, 80, 90, 100, 110, 120, 130, 140, 150, 160];

export const TEAMS = ["wij", "zij"];

// The game ends when a team has MORE than 150 points (151+), counted on the
// rounded sheet (162 -> 16). If both pass it in the same round, the higher
// total wins; level totals play on.
export const TARGET = 151;

// Rounding to tens: a last digit of ROUND_UP_FROM or more rounds up
// (85 -> 9, 84 -> 8). Each team is rounded on its own, so a round can add up
// to 17. To be confirmed with the table (maybe 46 -> 4, 47 -> 5): change it
// here only.
export const ROUND_UP_FROM = 5;

// Everyone has dealt once after this many rounds; the sheet draws a line.
export const ROUNDS_PER_CYCLE = 4;
