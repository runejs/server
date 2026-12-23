/**
 * How long what a script puts in the world for `ticks` stands there: a tick less, since the game counts from the tick it is
 * put there in. A door opened for 500 swings back 499 ticks later, a chest opened for 300 shuts after 299, a web cut for 100
 * is whole after 99 (all recorded, OSRS); Lost City's engine counts the same (Loc.turn, after the players' turns).
 * For an object's length out of a script (`loc_add`, `loc_change`, `loc_del`), not for one read off a recording. An NPC's is
 * counted from the tick after, and needs none of this.
 */
// UNVERIFIED (CW-57): for a cactus, a curtain, a manhole, the hopper's lever, West Ardougne's wall, the Kalphite tunnels' rope,
// pineapples, bananas, onions, cabbages, mithril seeds' flowers and Hector's chest the tick only follows from the counting: no
// recording shows theirs. One of each would settle it.
export const standsFor = (ticks: number): number => ticks - 1;
