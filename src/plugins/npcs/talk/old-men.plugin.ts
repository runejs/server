import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from './plain-talk';

/**
 * Two men who have been alone too long. The weird one by the Kalphites' lair: Lost City 377's kalphite_oldman.rs2, word for word the OSRS
 * wiki's Transcript:Weird Old Man (rev 14615959). The strange one who digs among the Barrows: that wiki's Transcript:Strange Old Man (rev
 * 14438696), without the warnings of the tunnels, which OSRS lets one turn off through him, and without its miniquest of 2024.
 *
 * UNVERIFIED (CW-122): the strange one stands in OSRS's transcript alone, and his faces are after the weird one's. A film of 2005 to 2007 of
 * him would settle both.
 */
const SCREAM = 'AAAAAAAAARRRRRRGGGGGHHHHHHHH!';
const TOME = 'rs:crumbling_tome';

const secret = (told: string): DialogueTree => [
    npc => [Mood.shifty, `Pst, wanna hear a secret?`],
    options => [
        `Sure!`,
        [player => [Mood.happy, `Sure!`], npc => [Mood.shock, told]],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`]],
    ],
];

/** He screams for as long as one asks him what is wrong. */
const scream = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    for (let asks = true; asks; ) {
        asks = false;
        await dialogue(
            [player, { npc, key: 'npc' }],
            [
                npc => [Mood.scared, SCREAM],
                options => [
                    `What's wrong?`,
                    [player => [Mood.quiz, `What's wrong?`], execute(() => (asks = true))],
                    `I'll leave you to it then...`,
                    [player => [Mood.confused, `I'll leave you to it then...`]],
                ],
            ],
        );
    }
};

type Said = DialogueTree | ((action: NpcInteractionAction) => Promise<void>);
const oneOf =
    (sayings: Said[]) =>
    async (action: NpcInteractionAction): Promise<void> => {
        const said = sayings[randomBetween(0, sayings.length - 1)];
        await (typeof said === 'function' ? said(action) : dialogue([action.player, { npc: action.npc, key: 'npc' }], said));
    };

const WEIRD: Said[] = [
    [npc => [Mood.laugh, `She likes to be tickled hehehehe.`], player => [Mood.confused, `Okay...`]],
    [npc => [Mood.neutral, `No thanks, I don't want any.`]],
    secret(`They've got six legs... SIX!`),
    scream,
];

const noBook = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (await dialogue([player, { npc, key: 'npc' }], [npc => [Mood.angry, `What? I didn't ask for a book!`]])) {
        giveOrDrop(player, { itemId: gameId(TOME), amount: 1 });
    }
};
const STRANGE: Said[] = [
    secret(`They're not normal!`),
    [
        npc => [Mood.happy, `Knock knock.`],
        player => [Mood.quiz, `Who's there?`],
        npc => [Mood.laugh, `A big scary monster HAHAHAHAHAHAHAHAHAHA!`],
        player => [Mood.confused, `Okay...`],
    ],
    scream,
    noBook,
];
const digs = async (action: NpcInteractionAction): Promise<void> => {
    if (await dialogue([action.player, { npc: action.npc, key: 'npc' }], [npc => [Mood.happy, `Dig, dig, dig.`]])) {
        await oneOf(STRANGE)(action);
    }
};

const talkOf = (npcs: string, sayings: Said[]) => ({ ...plainTalk(npcs, []), handler: oneOf(sayings) });

export default {
    pluginId: 'rs:old_men',
    hooks: [talkOf('rs:weird_old_man', WEIRD), talkOf('rs:strange_old_man', [...STRANGE, digs])],
} as ContentPlugin;
