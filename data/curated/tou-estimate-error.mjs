// How far off the time-of-use estimate was, measured (add-household-bill-check 3.3, plan-finder "Verification").
// Three ResStock homes with hourly data were priced twice on the same URDB rate: exactly from the hours, and
// from the monthly totals alone spread by the state's typical single-family pattern. The spread is what that
// comparison found, so a household reading an estimated bill is told how wrong it has been, not just that it
// is an estimate. The measurements themselves live in verify/reference/tou-estimate-errors.json, which
// verify/tests/core/tou-estimate.test.mjs reruns; a test keeps the two in step.

/** Each home's percent error (estimate minus exact, over exact), low first. */
export const PERCENTS = [-4.9, 0.4, 4.2];

export const TESTED = '2026-11-21';

/** The sentence an estimated answer carries, so the reader can size the error themselves. */
export const MEASURED = `On ${PERCENTS.length} homes with hourly meter data, priced both ways on the same rate, this estimate came out between ${PERCENTS[0]}% and +${PERCENTS[PERCENTS.length - 1]}% of the exact bill (measured ${TESTED}). That is what it was on those homes, not a bound on yours.`;
