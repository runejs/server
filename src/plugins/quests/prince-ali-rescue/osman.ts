import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import { gameId } from '@engine/config/item-keys';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { NEW_KEY_PRICE, lostTheKey, osmanCanMakeKey } from './recipes';
import {
    BLONDE_WIG,
    BRONZE_BAR,
    BRONZE_KEY,
    KEY_PRINT,
    KeyStatus,
    PASTE,
    PINK_SKIRT,
    ROPE,
    Stage,
    carries,
    keyStatusOf,
    ownsKey,
    setKeyStatus,
    setStage,
    stageOf,
} from './stages';

/**
 * Osman the spymaster, in Al Kharid's palace: 2004scape's osman.rs2. He explains the rescue, has the key made from a
 * print and a bronze bar, and says what is still missing.
 */

type Label = 'instructions' | 'firstThing' | 'secondThing' | 'betterGo';

const prequest: DialogueTree = [
    osman => [Mood.shifty, `Hello, I am Osman. With what can I assist you?`],
    options => [
        `You don't seem very tough. Who are you?`,
        [
            player => [Mood.neutral, `You don't seem very tough. Who are you?`],
            osman => [Mood.shifty, `I am in the employ of the Emir. That is all you need to know.`],
        ],
        `I hear wild rumours about a prince.`,
        [
            player => [Mood.neutral, `I hear wild rumours about a prince.`],
            osman => [Mood.shifty, `The prince is not here. He is...away. If you can be trusted, speak to the chancellor, Hassan.`],
        ],
        `I am just being nosy.`,
        [
            player => [Mood.shifty, `I am just being nosy.`],
            osman => [Mood.shifty, `That bothers me not. The secrets of Al-Kharid protect themselves.`],
        ],
    ],
];

/** @osman_still_need: the rescue kit item by item. */
const stillNeed = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    const keyLine: DialogueTree =
        stage !== 'complete' && stage >= Stage.prepFinished
            ? carries(player, BRONZE_KEY)
                ? [osman => [Mood.shifty, `You have the key, good.`]]
                : [osman => [Mood.shifty, `You can collect the key from Leela.`]]
            : [osman => [Mood.shifty, `A print of the key in soft clay and a bronze bar. Then, collect the key from Leela.`]];
    return [
        player => [Mood.neutral, `Can you tell me what I still need to get?`],
        ...keyLine,
        carries(player, BLONDE_WIG)
            ? osman => [Mood.shifty, `The wig you have got, well done.`]
            : osman => [Mood.shifty, `You need to make a blonde wig somehow. Leela may help.`],
        carries(player, PINK_SKIRT)
            ? osman => [Mood.shifty, `You have got the skirt, good.`]
            : osman => [Mood.shifty, `You will need a skirt that looks the same as Keli's`],
        carries(player, PASTE)
            ? osman => [Mood.shifty, `You have the skin paint, well done. I thought you would struggle to make that.`]
            : osman => [Mood.shifty, `Something to make the prince's skin appear lighter.`],
        carries(player, ROPE)
            ? osman => [Mood.shifty, `Yes, you have the rope.`]
            : osman => [Mood.shifty, `A rope with which to tie Keli up.`],
        osman => [Mood.shifty, `Once you have everything, go to Leela. She must be ready to get the prince away.`],
    ];
};

const instructionParts = (player: Player) => ({
    instructions: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `The chancellor trusts me. I have come for instructions.`],
        osman => [
            Mood.shifty,
            `Our prince is captive by the Lady Keli. We just need to make the rescue. There are two things we need you to do.`,
        ],
        options => [
            `What is the first thing I must do?`,
            [player => [Mood.neutral, `What is the first thing I must do?`], goTo('firstThing')],
            `What is the second thing you need?`,
            [player => [Mood.neutral, `What is the second thing you need?`], goTo('secondThing')],
        ],
    ],
    firstThing: (goTo: GoTo<Label>): DialogueTree => [
        osman => [
            Mood.shifty,
            `The prince is guarded by some stupid guards and a clever woman. The woman is our only way to get the prince out. Only she can walk freely about the area.`,
        ],
        osman => [
            Mood.shifty,
            `I think you will need to tie her up. One coil of rope should do for that. Then, disguise the prince as her to get him out without suspicion.`,
        ],
        player => [Mood.neutral, `How good must the disguise be?`],
        osman => [
            Mood.shifty,
            `Only enough to fool the guards at a distance. Get a skirt like hers. Same colour, same style. We will only have a short time.`,
        ],
        osman => [Mood.shifty, `Get a blonde wig, too. That is up to you to make or find. Something to colour the skin of the prince.`],
        osman => [
            Mood.shifty,
            `My daughter and top spy, Leela, can help you. She has sent word that she has discovered where they are keeping the prince.`,
        ],
        osman => [Mood.shifty, `It's near Draynor Village. She is lurking somewhere near there now.`],
        options => [
            `Explain the first thing again.`,
            [player => [Mood.neutral, `What is the first thing I must do?`], goTo('firstThing')],
            `What is the second thing you need?`,
            [player => [Mood.neutral, `What is the second thing you need?`], goTo('secondThing')],
            `Okay, I better go find some things.`,
            [goTo('betterGo')],
        ],
    ],
    secondThing: (goTo: GoTo<Label>): DialogueTree => [
        osman => [Mood.shifty, `We need the key, or we need a copy made. If you can get some soft clay then you can copy the key...`],
        osman => [
            Mood.shifty,
            `...If you can convince Lady Keli to show it to you for a moment. She is very boastful. It should not be too hard.`,
        ],
        osman => [Mood.shifty, `Bring the imprint to me, with a bar of bronze.`],
        options => [
            `What is the first thing I must do?`,
            [player => [Mood.neutral, `What is the first thing I must do?`], goTo('firstThing')],
            `What exactly is the second thing you need?`,
            [player => [Mood.neutral, `What exactly is the second thing you need?`], goTo('secondThing')],
            `Okay, I better go find some things.`,
            [goTo('betterGo')],
        ],
    ],
    betterGo: (): DialogueTree => [
        player => [Mood.neutral, `Okay, I had better go find some things.`],
        osman => [Mood.shifty, `May good luck travel with you. Don't forget to find Leela. It can't be done without her help.`],
        execute(() => setStage(player, Stage.spokenOsman)),
    ],
});

/** @osman_items: a lost key replaced, the key made, or what is still needed. */
const itemsTalk = (player: Player): DialogueTree => {
    const status = keyStatusOf(player);
    const stage = stageOf(player);
    if (lostTheKey(status, ownsKey(player))) {
        // 2004scape's guessed moods; its script goes on to take the coins from a player who has too few
        const lost: DialogueTree = [
            player => [Mood.sad, `I'm afraid I lost that key you gave me.`],
            osman => [Mood.angry, `Foolish ${player.appearance.gender === 0 ? 'man' : 'woman'}! A new key will cost 15gp.`],
        ];
        if (coinsHeld(player) < NEW_KEY_PRICE) {
            return [
                ...lost,
                player => [Mood.sad, `I haven't got 15 coins with me.`],
                osman => [Mood.neutral, `Then come back to me when you do.`],
            ];
        }
        return [
            ...lost,
            player => [Mood.neutral, `Here, I have 15gp.`],
            execute(() => {
                payCoins(player, NEW_KEY_PRICE);
                setKeyStatus(player, KeyStatus.made);
            }),
            text => `That is good. I will have another key made. You may collect it from Leela.`,
        ];
    }
    if (osmanCanMakeKey(status, player.inventory)) {
        return [
            osman => [Mood.shifty, `Well done; we can make the key now.`],
            execute(() => {
                takeItems(player, gameId(KEY_PRINT), 1);
                takeItems(player, gameId(BRONZE_BAR), 1);
                setKeyStatus(player, KeyStatus.made);
            }),
            text => `Osman takes the key imprint and the bronze bar.`,
            osman => [Mood.shifty, `Pick the key up from Leela.`],
            options => [
                `Thank you. I will try to find the other items.`,
                [player => [Mood.neutral, `Thank you. I will try to find the other items.`]],
                `Can you tell me what I still need to get?`,
                stillNeed(player),
            ],
        ];
    }
    if (stage !== 'complete' && stage >= Stage.prepFinished) {
        return [
            osman => [Mood.shifty, `I hear from Leela that you are well on the way with the rescue. I am always kept informed, you know.`],
        ];
    }
    return stillNeed(player);
};

const talk = (player: Player, npc: Npc, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'osman' }], tree);

export const talkToOsman: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        await talk(player, npc, prequest);
    } else if (stage === Stage.started) {
        await converse([player, { npc, key: 'osman' }], instructionParts(player), 'instructions');
    } else if (stage === Stage.saved) {
        await talk(player, npc, [
            osman => [Mood.shifty, `The prince is safe and on his way home with Leela. You can pick up your payment from the chancellor.`],
        ]);
    } else if (stage === 'complete') {
        await talk(player, npc, [
            osman => [Mood.shifty, `Well done, A great rescue. I will remember you if I have anything dangerous to do.`],
        ]);
    } else {
        await talk(player, npc, itemsTalk(player));
    }
};

/** The print or the bar handed to Osman while he waits for them; anything else is nothing to him. */
export const itemOnOsman: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (stageOf(player) !== Stage.spokenOsman) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await talk(player, npc, itemsTalk(player));
};
