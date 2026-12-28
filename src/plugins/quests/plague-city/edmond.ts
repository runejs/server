import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { pullsGrill } from './pull';
import { Item, QUEST_ID, Stage, begins, comesTo, hasOne, isDone, notes, notesOf, stageOf } from './stages';

/**
 * Edmond, in his garden and, from the digging until the end, in the sewer.
 *
 * UNVERIFIED (CB-120): the faces, Lost City's where it has the line and by their likeness where it has not.
 */

const TELL_ME_MORE = `Tell me more about the plague.`;
const CAN_I_HELP = `Can I help find her?`;
const HAVE_TO_GO = `I'm sorry, I have to go.`;
const LEAVES: DialogueTree = [
    player => [Mood.neutral, HAVE_TO_GO],
    edmond => [Mood.sad, `Well if you hear anything about Elena please tell me.`],
    player => [Mood.neutral, `I will, Goodbye.`],
];
const offersHelp = (player: Player): DialogueTree => [
    player => [Mood.quiz, CAN_I_HELP],
    edmond => [
        Mood.confused,
        `Really, would you? I've been working on a plan to get into West Ardougne, but I'm too old and tired to carry it through.`,
    ],
    edmond => [
        Mood.neutral,
        `If you're going into West Ardougne you'll need protection from the plague. My wife made a special gasmask for Elena with dwellberries rubbed into it.`,
    ],
    edmond => [Mood.neutral, `Dwellberries help repel the virus!\nWe need some more though...`],
    player => [Mood.quiz, `Where can I find these Dwellberries?`],
    execute(() => begins(player)),
    edmond => [Mood.neutral, `The only place I know of is McGrubor's Wood just north of the Rangers' Guild.`],
    player => [Mood.happy, `Ok, I'll go and get some.`],
    edmond => [Mood.neutral, `The foresters keep a close eye on it, but there is a back way in.`],
];
const WHAT_HAPPENED: DialogueTree = [
    player => [Mood.quiz, `What's happened to her?`],
    edmond => [Mood.sad, `Elena's a missionary and a healer. Three weeks ago she managed to cross the Ardougne wall...`],
    edmond => [
        Mood.sad,
        `No-one's allowed to cross the wall in case they spread the plague. But after hearing the screams of suffering she felt she had to help.`,
    ],
    edmond => [Mood.sad, `She said she'd be gone for a few days but we've heard nothing since.`],
    options => [
        TELL_ME_MORE,
        [
            player => [Mood.neutral, TELL_ME_MORE],
            edmond => [
                Mood.sad,
                `The mourners can tell you more than me. They're the only ones allowed to cross the border. I do know the plague is a horrible way to go... That's why Elena felt she had to go help.`,
            ],
            options => [CAN_I_HELP, [leadTo(offersHelp)], HAVE_TO_GO, LEAVES],
        ],
        CAN_I_HELP,
        [leadTo(offersHelp)],
        HAVE_TO_GO,
        LEAVES,
    ],
];
const AT_FIRST: DialogueTree = [
    player => [Mood.happy, `Hello old man.`],
    edmond => [Mood.sad, `Sorry, I can't stop to talk...`],
    player => [Mood.quiz, `Why, what's wrong?`],
    edmond => [Mood.sad, `I've got to find my daughter. I pray that she is still alive...`],
    options => [
        `What's happened to her?`,
        WHAT_HAPPENED,
        `Well, good luck finding her.`,
        [player => [Mood.neutral, `Well, good luck finding her.`]],
    ],
];

const wantsBerries = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello Edmond.`],
    edmond => [Mood.quiz, `Have you got the dwellberries yet?`],
    ...(player.inventory.has(Item.dwellberries)
        ? [player => [Mood.happy, `Yes I've got some here.`], edmond => [Mood.neutral, `Take them to my wife Alrena, she's inside.`]]
        : [
              player => [Mood.sad, `Sorry, I'm afraid not.`],
              edmond => [Mood.neutral, `You'll probably find them in McGrubor's Wood it's just west of Seers village.`],
              player => [Mood.happy, `Ok, I'll go and get some.`],
              edmond => [Mood.neutral, `The foresters keep a close eye on it, but there is a back way in.`],
          ]),
];

const tellsOfDigging = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hi Edmond, I've got the gasmask now.`],
    edmond => [
        Mood.neutral,
        `Good stuff, now for the digging. Beneath us are the Ardougne sewers, there you'll find access to West Ardougne.`,
    ],
    execute(() => comesTo(player, Stage.softensSoil)),
    edmond => [
        Mood.neutral,
        `The problem is the soil is rock hard. You'll need to pour on several buckets of water to soften it up. I'll keep an eye out for the mourners.`,
    ],
];

const THE_GRILL: DialogueTree = [
    player => [
        Mood.confused,
        `Edmond, I can't get through to West Ardougne! There's an iron grill blocking my way, I can't pull it off alone.`,
    ],
    edmond => [Mood.neutral, `If you get some rope you could tie to the grill, then we could both pull it at the same time.`],
];

const notFoundYet = (edmondsAnswer: string): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    edmond => [Mood.quiz, `Have you found Elena yet?`],
    player => [Mood.sad, `Not yet, it's a big city over there.`],
    edmond => [Mood.sad, edmondsAnswer],
];

const THANKS: DialogueTree = [
    edmond => [Mood.happy, `Thank you, thank you! Elena beat you back by minutes.`],
    edmond => [
        Mood.happy,
        `Now I said I'd give you a reward. What can I give you as a reward I wonder? Here take this magic scroll, I have little use for it but it may help you.`,
    ],
];

const ANY_MORE = `Do you have any more of those scrolls?`;
const NO_PROBLEM = `No problem.`;
const afterwards = (player: Player): DialogueTree => [
    edmond => [Mood.happy, `Ah hello again and thank you again for rescuing my daughter.`],
    ...(notesOf(player).readScroll || player.inventory.has(Item.scroll)
        ? [player => [Mood.happy, NO_PROBLEM]]
        : [options => [ANY_MORE, [leadTo(anotherScroll)], NO_PROBLEM, [player => [Mood.happy, NO_PROBLEM]]]]),
];
const anotherScroll = (player: Player): DialogueTree => [
    player => [Mood.quiz, ANY_MORE],
    ...(hasOne(player, Item.scroll)
        ? [edmond => [Mood.neutral, `But you've already got one! It's in your bank.`]]
        : [edmond => [Mood.happy, `Yes, here you go.`], execute(() => giveOrDrop(player, { itemId: gameId(Item.scroll), amount: 1 }))]),
];

const answer = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) return afterwards(player);
    if (stage === Stage.notStarted) return AT_FIRST;
    if (stage === Stage.started) return wantsBerries(player);
    if (stage === Stage.hasMask) return tellsOfDigging(player);
    if (stage < Stage.soilIsSoft) {
        return [
            edmond => [Mood.quiz, `How's it going?`],
            player => [Mood.neutral, `I still need to pour more buckets of water on the soil.`],
        ];
    }
    if (stage === Stage.soilIsSoft) {
        return [
            player => [Mood.happy, `I've soaked the soil with water.`],
            edmond => [Mood.happy, `That's great, it should be soft enough to dig through now.`],
        ];
    }
    if (stage === Stage.dugThrough) return THE_GRILL;
    if (stage === Stage.tiedRope) {
        return [
            player => [Mood.neutral, `I've tied a rope to the grill over there, will you help me pull it off?`],
            edmond => [Mood.neutral, `Alright, let's get to it...`],
        ];
    }
    if (stage < Stage.showedPicture) return notFoundYet(`Don't forget to look for my friend Jethick. He may be able to help.`);
    return stage < Stage.freedElena ? notFoundYet(`I hope it's not too late.`) : THANKS;
};

/** What is left of the quest in the pack goes with it; the scroll comes. */
const LEFT_OVER = [Item.picture, Item.key, Item.warrant, Item.note, Item.book];
const isRewarded = (player: Player): void => {
    for (const item of LEFT_OVER) {
        while (player.removeFirstItem(item) !== -1) {}
    }
    notes(player, { edmondIsBelow: true });
    giveOrDrop(player, { itemId: gameId(Item.scroll), amount: 1 });
    player.setQuestProgress(QUEST_ID, 'complete');
};

export const talkToEdmond: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const heard = await dialogue([player, { npc, key: 'edmond' }], answer(player));
    if (!heard || !player.inWorld || stageOf(player) !== stage) {
        return;
    }
    if (stage === Stage.tiedRope) {
        await pullsGrill(player);
    } else if (stage === Stage.freedElena) {
        isRewarded(player);
    }
};
