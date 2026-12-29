import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { toNote } from '@engine/world/items/item';
import { THINGS, type Thing } from './things';

/** The favour a player is doing him, in their save: so it outlives a logout, and what has been brought already is not asked for again. */
export type Favour =
    | { kind: 'thing'; key: string; left: number }
    | { kind: 'letter'; to: Receiver }
    | { kind: 'monster'; isBeaten?: boolean };

export const RECEIVERS = ['abbot', 'aereck', 'lawrence', 'priest', 'oracle', 'reldo', 'thurgo'] as const;
export type Receiver = (typeof RECEIVERS)[number];

const SAVED = 'wiseOldMansFavour';
export const favourOf = (player: Player): Favour | undefined => player.savedMetadata[SAVED] as Favour | undefined;
export const endsFavour = (player: Player): void => {
    delete player.savedMetadata[SAVED];
};

export const LETTER = 'rs:old_man_s_message';
export const carriesLetter = (player: Player): boolean => player.inventory.has(gameId(LETTER));
export const carriesLetterTo = (player: Player, to: Receiver): boolean => {
    const favour = favourOf(player);
    return favour?.kind === 'letter' && favour.to === to && carriesLetter(player);
};

const FEWEST = 3;
const MOST = 15;

const couldMake = (player: Player, { needs = {}, after }: Thing): boolean =>
    Object.entries(needs).every(([skill, level]) => player.skills[skill as SkillName].levelForExp >= level) &&
    (!after || questProgressOf(player, after) === 'complete');

/** Each of his 59 favours is as likely as the next (Ash, 4 December 2019), but for things the player lacks the skill to make. */
export const possibleFavours = (player: Player): Favour[] => [
    ...Object.entries(THINGS)
        .filter(([, thing]) => couldMake(player, thing))
        .map(([key]): Favour => ({ kind: 'thing', key, left: 0 })),
    ...RECEIVERS.map((to): Favour => ({ kind: 'letter', to })),
    { kind: 'monster' },
];

export const thinksOfFavour = (player: Player): Favour => {
    const possible = possibleFavours(player);
    const favour = possible[randomBetween(0, possible.length - 1)];
    if (favour.kind === 'thing') {
        favour.left = randomBetween(FEWEST, MOST);
    }
    player.savedMetadata[SAVED] = favour;
    return favour;
};

/** What he takes for a thing: itself, and pure essence for rune essence. */
export const takenFor = (key: string): string[] => [key, ...(THINGS[key].orElse ? [THINGS[key].orElse] : [])];
export const carriedOf = (player: Player, key: string): number =>
    takenFor(key).reduce((sum, each) => sum + player.inventory.amount(gameId(each)), 0);
/** Whether a player has it in bank notes, which what lies in heaps by itself has none of: feathers, arrows, knives. */
export const carriesNotesOf = (player: Player, key: string): boolean =>
    takenFor(key)
        .map(each => toNote(gameId(each)))
        .some(note => note !== -1 && player.inventory.has(note));
