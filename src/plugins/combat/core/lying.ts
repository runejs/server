/**
 * How long a dead monster lies before it is removed, by its death's sequence, where that is longer than two ticks. Jagex lengthened it as they
 * remade monsters with a slower fall: OSRS's recordings, and only for those sequences which our cache has the same as OSRS's, every frame as
 * long (compared by script; OSRS has their last pose held for longer in the two giants', which nobody sees: they are gone by then). The bears'
 * differ, and the imps', dogs', scorpions' and ghosts' are remade after our cache: they lie two ticks, as all others do.
 *
 * UNVERIFIED (CB-66): that these lay as long by October 2006. The dragons', demons', giants', bats' and giant rats' were remade between May
 * (Lost City 377's cache) and then. A film of one of them killed, of November 2006 to 2007, would settle it.
 */
export const LIES: Readonly<Record<number, number>> = {
    // bdrag_death, 5 of 6 recorded; dragon_death, 3 of 3 in ordinary worlds (5 in the special ones)
    28: 6,
    92: 6,
    // demon_death and demon_death_greater, 8 of 8; demon_update_death, 2 of 2
    67: 5,
    68: 5,
    4677: 5,
    // croc_death, 24 of 28
    2038: 4,
    // The Fight Cave's: magmaquris_death, lizard_cleric_death, igniferum_death and TzTok-Jad's lordmagmus_death, 528 of 561
    2630: 4,
    2638: 4,
    2646: 4,
    2654: 6,
    // giant_update_basic_death, 339 of 443; _moss_, 2 of 3; _fire_, 8 of 8; _ice_, 6 of 7
    4653: 4,
    4659: 6,
    4668: 4,
    4673: 6,
    // bat_rework_death_small, 7 of 7
    4918: 4,
    // giant_rat_update_death, 2 of 2 in ordinary worlds (4 in the special ones)
    4935: 6,
};
