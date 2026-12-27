import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { BANANA_RUM, SLICED_BANANA_RUM } from '@plugins/quests/tai-bwo-wannai-trio/stages';
import { CHEST_KEY, KARAMJAN_RUM, Stage, carries, setStage, stageOf } from './stages';

/**
 * Redbeard Frank on Port Sarim's quay: 2004scape's redbeard_frank.rs2, with the lines of the quest's rework of May 2006.
 * He starts the quest, takes the rum for Hector's chest key, and has another key made for one who lost theirs.
 */
// UNVERIFIED (CQ-31): "Arr, Matey!" and the talk about the customs are in videos of 15 May 2007 (SInMQzx1K1I, 0:28 to
// 0:50) and 18 November 2007 (vR0OxHCkSeg). Only OSRS's transcript has "lass", the answer to "Not right now", and "Not
// surprising, tis no easy task..."; the faces have no source. A video of 2006 would settle the words.

type Label = 'options' | 'treasure' | 'arr' | 'trade';

/** With a whole banana in its neck, and with slices of one: Tai Bwo Wannai Trio's. What Frank has against each. */
const SPOILT: [string, string][] = [
    [BANANA_RUM, `Arr - this here rum's got a banana stuck in it!`],
    [SLICED_BANANA_RUM, `Arr - I don't likes banana in me rum!`],
];

const participants = (player: Player, npc: Npc) => [player, { npc, key: 'frank' }];

/** The rum handed over: the tale, the key, and the Blue Moon Inn. */
const handRum = (player: Player): DialogueTree => [
    frank => [
        Mood.shifty,
        `Now a deal's a deal, I'll tell ye about the treasure. I used to serve under a pirate captain called One-Eyed Hector.`,
    ],
    frank => [
        Mood.shifty,
        `Hector were very successful and became very rich. But about a year ago we were boarded by the Customs and Excise Agents.`,
    ],
    frank => [Mood.sad, `Hector were killed along with many of the crew, I were one of the few to escape and I escaped with this.`],
    execute(() => {
        if (player.removeFirstItem(KARAMJAN_RUM) !== -1) {
            setStage(player, Stage.receivedKey);
            giveOrDrop(player, { itemId: gameId(CHEST_KEY), amount: 1 });
        }
    }),
    // UNVERIFIED (CW-115): without a full stop, on film (SInMQzx1K1I, 15 May 2007, 5:01); Lost City 377 has one. A film of 2006 would settle it.
    item => [CHEST_KEY, `Frank happily takes the rum... ... and hands you a key`],
    frank => [Mood.shifty, `This be Hector's key. I believe it opens his chest in his old room in the Blue Moon Inn in Varrock.`],
    frank => [Mood.neutral, `With any luck his treasure will be in there.`],
    options => [
        `Ok thanks, I'll go and get it.`,
        [player => [Mood.happy, `Ok thanks, I'll go and get it.`]],
        `So why didn't you ever get it?`,
        [
            player => [Mood.quiz, `So why didn't you ever get it?`],
            frank => [Mood.sad, `I'm not allowed in the Blue Moon Inn. Apparently I'm a drunken trouble maker.`],
        ],
    ],
];

/** UNVERIFIED (CQ-121): both games' words, so of August 2007; that he is seen to take it and give it back, and those two lines, RuneScape's. */
const givesBack = (player: Player, complaint: string): DialogueTree => [
    execute(() => {
        player.sendMessage('Frank happily takes the rum.');
        player.sendMessage('Frank hands you back the rum.');
    }),
    frank => [Mood.angry, complaint],
];

/** Why rum is hard to get off Karamja, and what the player says to it. */
const pastTheCustoms = (player: Player, answer: string): DialogueTree => [
    player => [Mood.quiz, `What do you mean?`],
    frank => [
        Mood.neutral,
        `The Customs office has been clampin' down on the export of spirits. You seem like a resourceful young ${player.appearance.gender === 0 ? 'lad' : 'lass'}, I'm sure ye'll be able to find a way to slip the stuff past them.`,
    ],
    player => [Mood.neutral, answer],
];

const parts = (player: Player): Parts<Label> => ({
    options: (goTo: GoTo<Label>): DialogueTree => [
        options => [
            ...(stageOf(player) === Stage.notStarted ? [`I'm in search of treasure.`, [goTo('treasure')]] : []),
            `Arr!`,
            [goTo('arr')],
            `Do you have anything for trade?`,
            [goTo('trade')],
        ],
    ],
    treasure: (): DialogueTree => [
        player => [Mood.shifty, `I'm in search of treasure.`],
        frank => [Mood.shifty, `Arr, treasure you be after eh? Well I might be able to tell you where to find some... For a price...`],
        player => [Mood.quiz, `What sort of price?`],
        frank => [Mood.neutral, `Well for example if you can get me a bottle of rum... Not just any rum mind...`],
        frank => [Mood.happy, `I'd like some rum made on Karamja Island. There's no rum like Karamja Rum!`],
        options => [
            `Ok, I will bring you some rum`,
            [
                execute(() => setStage(player, Stage.fetchRum)),
                player => [Mood.happy, `Ok, I will bring you some rum.`],
                frank => [Mood.happy, `Yer a saint, although it'll take a miracle to get it off Karamja.`],
                ...pastTheCustoms(player, `Well I'll give it a shot.`),
                frank => [Mood.laugh, `Arr, that's the spirit!`],
            ],
            `Not right now`,
            [
                player => [Mood.neutral, `Not right now.`],
                frank => [Mood.neutral, `Fair enough. I'll still be here and thirsty whenever you feel like helpin' out.`],
            ],
        ],
    ],
    arr: (goTo: GoTo<Label>): DialogueTree => [player => [Mood.laugh, `Arr!`], frank => [Mood.laugh, `Arr!`], goTo('options')],
    trade: (): DialogueTree => [
        player => [Mood.quiz, `Do you have anything for trade?`],
        frank => [Mood.neutral, `Nothin' at the moment, but then again the Customs Agents are on the warpath right now.`],
    ],
});

export const talkToFrank: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!(await dialogue(participants(player, npc), [frank => [Mood.laugh, `Arr, Matey!`]]))) {
        return;
    }
    const stage = stageOf(player);
    if (stage === Stage.fetchRum) {
        const hasRum = carries(player, KARAMJAN_RUM);
        const spoilt = SPOILT.find(([rum]) => carries(player, rum));
        await dialogue(participants(player, npc), [
            frank => [Mood.quiz, `Have ye brought some rum for yer ol' mate Frank?`],
            ...(hasRum || spoilt
                ? [player => [Mood.happy, `Yes, I've got some.`], ...(hasRum ? handRum(player) : givesBack(player, spoilt![1]))]
                : [
                      player => [Mood.sad, `No, not yet.`],
                      frank => [Mood.neutral, `Not surprising, tis no easy task to get it off Karamja.`],
                      ...pastTheCustoms(player, `Well I'll give it another shot.`),
                  ]),
        ]);
        return;
    }
    if (stage === Stage.receivedKey && !carries(player, CHEST_KEY)) {
        const done = await dialogue(participants(player, npc), [
            player => [Mood.sad, `I seem to have lost my chest key...`],
            frank => [Mood.neutral, `Arr, silly you. Fortunately I took the precaution to have another one made.`],
            execute(() => giveOrDrop(player, { itemId: gameId(CHEST_KEY), amount: 1 })),
            item => [CHEST_KEY, `Frank hands you a chest key`],
        ]);
        if (!done) {
            return;
        }
    }
    await converse(participants(player, npc), parts(player), 'options');
};

/** The rum used on Frank: the deal at stage 1, his own bottle to finish otherwise. */
export const rumOnFrank: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (stageOf(player) === Stage.fetchRum) {
        await dialogue(participants(player, npc), [player => [Mood.happy, `Frank, I have some Karamja Rum.`], ...handRum(player)]);
        return;
    }
    await dialogue(participants(player, npc), [frank => [Mood.happy, `Thanks fer the thought, but I still have to finish this bottle.`]]);
};

/**
 * Hector's casket shown to Frank after the quest (OSRS transcript, "Using the chest on Redbeard Frank after the
 * quest"). No source gives these lines' chathead moods.
 */
export const casketOnFrank: itemOnNpcActionHandler = ({ player, npc }) => {
    if (stageOf(player) !== 'complete') {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    dialogue(
        [player, { npc, key: 'frank' }],
        [
            // UNVERIFIED (CQ-6): the faces; the OSRS transcript has only the words.
            player => [Mood.neutral, `I have the treasure, would you like a share?`],
            frank => [Mood.neutral, `No ${player.appearance.gender === 0 ? 'lad' : 'lass'}, you got it fair and square.`],
            frank => [Mood.neutral, `You enjoy it. It's what Hector would have wanted.`],
        ],
    );
};
