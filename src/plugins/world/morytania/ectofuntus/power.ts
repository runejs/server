import type { Player } from '@engine/world/actor/player/player';

/** The units of power a player has produced at the Ectofuntus and not been paid for yet. */
const KEY = 'ectofuntusPower';

/**
 * "It is possible to use this function up to twelve times before having to speak with an Acolyte to receive your Ecto-Tokens"
 * (Jagex's manual, article 1710); "U get 60 tickets for 12 bonemeals n worship" (a guide on film, 24 September 2006, YouTube
 * GinniTwHcog). OSRS raised it to 13 in 2015 and to 200 in 2017.
 */
const MOST_UNITS = 12;
/** "For every unit of power produced we will give you five Ectotokens." */
const TOKENS_A_UNIT = 5;

const units = (player: Player): number => (player.savedMetadata[KEY] as number | undefined) ?? 0;

export const hasRoomForPower = (player: Player): boolean => units(player) < MOST_UNITS;

export const producePower = (player: Player): void => {
    player.savedMetadata[KEY] = units(player) + 1;
};

/** The tokens the disciples owe the player. */
export const tokensEarned = (player: Player): number => units(player) * TOKENS_A_UNIT;

export const settlePower = (player: Player): void => {
    delete player.savedMetadata[KEY];
};
