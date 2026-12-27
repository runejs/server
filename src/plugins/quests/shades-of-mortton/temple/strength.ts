/**
 * How strong Mort'ton's temple is, and what that means for its walls. All of it is the temple's, not a player's: whoever builds makes it
 * stronger, every blow of a shade's weaker.
 *
 * It is counted in the resources that builders spend. Measured in OSRS 1846: a per cent for each 40 spent, a tenth of one off for a blow
 * (rune-js-research, over the ticks 7526 to 7912).
 *
 * UNVERIFIED (CQ-111 l): both numbers: that recording is of a League, and no other has the temple. One of an ordinary world would settle them.
 */
export const PER_CENT = 40;
export const BLOW = PER_CENT / 10;

/** How high a piece of wall stands: nothing but its foot at 0, whole at 10. */
export const WHOLE = 10;

/**
 * UNVERIFIED (CQ-111 a): from how much on a piece can be built to a step, and up to how much the temple bears it there. Recorded are the first
 * step, built at 2% and taken down again at 2 to 4 (t7540 to 7891), and 25 blows from one step to the next, all pieces round (t10284 to
 * 10440); the rest is laid out evenly between those and the 25% at which the counter stops. A recording of somebody building without a
 * bracelet would settle it.
 */
const BUILT_FROM = { first: 2, whole: 25 };
const BORNE_FROM = { first: 5, each: 2.5 };

/**
 * UNVERIFIED (CQ-111 b): how strong it can get. Whole at t9955 and again at t10198, with some two blows a tick on it, it had fallen below what
 * its walls want 127 and 85 ticks later: about 40%.
 */
export const STRONGEST = 40 * PER_CENT;

/** The highest step a piece can be built to. */
export const canBeBuiltTo = (strength: number): number => {
    const percentage = strength / PER_CENT;
    const { first, whole } = BUILT_FROM;
    return percentage < first ? 0 : Math.min(WHOLE, 1 + Math.floor(((percentage - first) * (WHOLE - 1)) / (whole - first)));
};

/** The highest step the temple bears a piece at; a blow brings down what stands higher. */
export const bears = (strength: number): number => {
    const percentage = strength / PER_CENT;
    return percentage < BORNE_FROM.first ? 0 : Math.min(WHOLE, 1 + Math.floor((percentage - BORNE_FROM.first) / BORNE_FROM.each));
};

/** The counter's "Repair State": the strength up to 25, and from the first piece that is whole on 30 and five for each more. */
const COUNTED_TO = 25;
const FIRST_WHOLE = 30;
const EACH_MORE = 5;
export const repairState = (strength: number, wholePieces: number): number =>
    wholePieces > 0 ? FIRST_WHOLE + (wholePieces - 1) * EACH_MORE : Math.min(COUNTED_TO, Math.floor(strength / PER_CENT));
