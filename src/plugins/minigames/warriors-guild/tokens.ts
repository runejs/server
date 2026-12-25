import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Warriors' Guild's tokens. What the dummies, the catapult and the shot put earn is written in the staff's book, and the staff pay
 * it out ("Claim-Tokens"). The kegs' stay with Jimmy until he is asked to write them in (OSRS wiki, Transcript:Jimmy).
 */
export const TOKEN = 'rs:warrior_guild_token';
const BOOK = 'warriorsGuildTokens';
const KEGS = 'warriorsGuildKegTokens';

const written = (player: Player, where: string): number => {
    const amount = player.savedMetadata[where];
    return typeof amount === 'number' ? amount : 0;
};

export const tokensEarned = (player: Player): number => written(player, BOOK);
export const earnTokens = (player: Player, amount: number): void => {
    player.savedMetadata[BOOK] = tokensEarned(player) + amount;
};

export const kegTokens = (player: Player): number => written(player, KEGS);
export const earnKegTokens = (player: Player, amount: number): void => {
    player.savedMetadata[KEGS] = kegTokens(player) + amount;
};
/** Jimmy writes the kegs' tokens into the staff's book. */
export const writeKegsIn = (player: Player): void => {
    earnTokens(player, kegTokens(player));
    player.savedMetadata[KEGS] = 0;
};

/** Hands over all that is written down; the book is empty once they are in the pack, and not before. */
export const payTokens = (player: Player): void => {
    const amount = tokensEarned(player);
    if (amount > 0 && player.giveItem({ itemId: gameId(TOKEN), amount })) {
        player.savedMetadata[BOOK] = 0;
    }
};

/** How one of the staff answers; what the player says to it, where they say something. */
interface Answers {
    none: string;
    noneReply: string;
    full: string;
    fullReply?: string;
    pays: (tokens: string) => string;
}

const STAFFS: Answers = {
    none: `I'm afraid you have not earned any tokens yet. Try some of the activities around the guild to earn some.`,
    noneReply: `Ok, I'll go see what I can find.`,
    full: `You don't have space to carry them.`,
    pays: tokens => `Of course! Here you go, you've earned ${tokens}!`,
};
export const SHANOMIS: Answers = {
    none: `No tokens earned have you. In training activities participate you must.`,
    noneReply: `Okay, I'll go see what I can find to do around here to earn some tokens.`,
    full: `No space you have carry them for.`,
    fullReply: `Right, I need space in my pack for them. I'll be back!`,
    pays: tokens => `Yes yes! Earned you have ${tokens}!`,
};

/**
 * "May I claim my tokens please?", asked in talk or by the option.
 *
 * UNVERIFIED (WG-54): the words are the OSRS wiki's transcripts' of today, the faces ours. A film of 2006-07 of somebody claiming would
 * settle both.
 */
export const claimTokens = async (player: Player, npc: Npc, answers = STAFFS): Promise<void> => {
    const amount = tokensEarned(player);
    const answer = (): DialogueTree => {
        if (amount === 0) {
            return [staff => [Mood.neutral, answers.none], player => [Mood.neutral, answers.noneReply]];
        }
        if (!player.inventory.canFit({ itemId: gameId(TOKEN), amount })) {
            return [
                staff => [Mood.neutral, answers.full],
                ...(answers.fullReply ? [(player: Player) => [Mood.neutral, answers.fullReply]] : []),
            ];
        }
        return [
            staff => [Mood.happy, answers.pays(`${amount} token${amount === 1 ? '' : 's'}`)],
            execute(() => payTokens(player)),
            player => [Mood.happy, `Thanks!`],
        ];
    };
    await dialogue([player, { npc, key: 'staff' }], [player => [Mood.quiz, `May I claim my tokens please?`], ...answer()]);
};
