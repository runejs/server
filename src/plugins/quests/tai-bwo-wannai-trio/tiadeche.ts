import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeItems } from '@plugins/travel/fare';
import {
    BAITED_VESSEL,
    MANUAL,
    RAW_KARAMBWAN,
    RAW_KARAMBWANJI,
    Stage,
    Tiadeche,
    VESSEL,
    sonWillReturn,
    stageOf,
    stateOf,
    update,
} from './stages';
import { boxShuts, saysMore, staysPut, talk } from './talk';

/** Tiadeche, the youngest son, who would catch a karambwan with a net by the shore east of the village: tbwt_tiadeche.rs2 and OSRS 75, t3660 on. */
const COOKED = ['rs:cooked_karambwan', 'rs:cooked_karambwan:3146'];
/** He lowers the pot two ticks after the box has shut, and has his word ten after that (75 t3695, 3697, 3707). */
const LOWERS_POT = { animation: 1193, after: 2 };
const FISHES_TICKS = 11;
const JINGLE = 'rs:tbwt_fishing';

const BEFORE = [
    [Mood.neutral, `Just leave a depressed fish hunter alone...`],
    [Mood.neutral, `I'll never be able to catch a Karambwan...`],
    [Mood.angry, `Go away! Can't you see I'm concentrating?`],
] as const;

const to = (player: Player, step: number): void => {
    if (stateOf(player).tiadeche < step) {
        update(player, { tiadeche: step });
    }
};

const bringsNews = (player: Player): DialogueTree => [
    // Two spaces: as recorded, and on a picture of Lost City's
    player => [Mood.neutral, `Tiadeche, I bring good news. Trufitus has communed with the gods -  your village is once again safe.`],
    player => [Mood.neutral, `Your father requests that you return to the village.`],
    execute(() => to(player, Tiadeche.wantsKarambwan)),
    tiadeche => [Mood.neutral, `I will return only when I have caught a Karambwan.`],
    asks,
];

const asks: DialogueTree[number] = options => [
    `What is a Karambwan?`,
    [
        player => [Mood.quiz, `What is a Karambwan?`],
        tiadeche => [Mood.neutral, `You don't know? The Karambwan is a species of octopus native to these waters.`],
        tiadeche => [Mood.neutral, `They have a monopoly on its sale in the pirate town of Brimhaven.`],
    ],
    `When will you be finished?`,
    [
        player => [Mood.quiz, `When will you be finished?`],
        tiadeche => [Mood.neutral, `At this rate, it could take forever.`],
        player => [Mood.neutral, `We don't have forever.`],
        tiadeche => [Mood.neutral, `Sometimes, oblivion is all I crave...`],
    ],
    `Is there anything I can do to help?`,
    [
        player => [Mood.quiz, `Is there anything I can do to help?`],
        tiadeche => [Mood.neutral, `I just don't know. You can try.`],
        player => [Mood.quiz, `What would you have me do?`],
        tiadeche => [Mood.neutral, `Something ... helpful?`],
    ],
    `How are you fishing for the Karambwan?`,
    [
        player => [Mood.quiz, `How are you fishing for the Karambwan?`],
        tiadeche => [Mood.neutral, `I'm trying to catch them with a net as they swim by.`],
        player => [Mood.quiz, `And ... ?`],
        tiadeche => [Mood.neutral, `They keep fighting loose of the twining.`],
    ],
];

const oneThingMore = (player: Player): DialogueTree => [
    tiadeche => [
        Mood.angry,
        `I cannot return just yet. We witness the change of a turning tide. The secrets of the Karambwan are to be unlocked!`,
    ],
    player => [Mood.bored, `...`],
    tiadeche => [Mood.neutral, `Before I return, I must ask you to do one thing.`],
    player => [Mood.quiz, `And that is?`],
    execute(() => to(player, Tiadeche.wantsManual)),
    tiadeche => [
        Mood.neutral,
        `Take a Karambwan vessel to my brother Tinsay. He is the academic amongst us. Tell him I have asked him to study it so that we may craft more of its type.`,
    ],
    player => [Mood.quiz, `Can I have the vessel back then?`],
    tiadeche => [Mood.shifty, `I need this to practice with. Why don't you craft another one?`],
    player => [Mood.shifty, `I ... never mind.`],
];

const isFetched = (player: Player): DialogueTree => {
    const { tiadeche, hasFirstCatch } = stateOf(player);
    const catches: DialogueTree =
        hasFirstCatch || player.inventory.has(RAW_KARAMBWAN)
            ? []
            : [
                  tiadeche => [Mood.happy, `I have caught another Karambwan! I think I ought to give it to you.`],
                  execute(() => handsFirstCatch(player)),
              ];
    const asked: DialogueTree = [...catches, tiadeche => [Mood.quiz, `Have you taken the Karambwan vessel to Tinsay?`]];
    if (tiadeche !== Tiadeche.manualWritten) {
        return [...asked, player => [Mood.neutral, `No, not yet.`], tiadeche => [Mood.neutral, `Please hurry! Time is of the essence!`]];
    }
    return [
        ...asked,
        player => [Mood.neutral, `Yes, I have.`],
        tiadeche => [Mood.neutral, `Did you ask for crafting instructions as I said?`],
        ...((player.inventory.has(MANUAL)
            ? [player => [Mood.neutral, `Yes. He gave me this.`], leadTo(takesManual)]
            : [
                  player => [Mood.neutral, `I did, but I think I've lost them...`],
                  tiadeche => [Mood.angry, `Well go back and ask him to make another copy!`],
              ]) as DialogueTree),
    ];
};

const handsFirstCatch = (player: Player): void => {
    if (!stateOf(player).hasFirstCatch) {
        update(player, { hasFirstCatch: true });
        giveOrDrop(player, { itemId: gameId(RAW_KARAMBWAN), amount: 1 });
    }
};

const takesManual = (player: Player): DialogueTree => {
    if (player.removeFirstItem(MANUAL) === -1) {
        return [];
    }
    to(player, Tiadeche.done);
    return [
        item => [MANUAL, `You hand over the crafting manual to Tiadeche.`],
        execute(() => player.music.jingle(JINGLE)),
        tiadeche => [Mood.happy, `Thank you so much. You cannot understand what all of this means to me and our people.`],
        leadTo(willReturn),
    ];
};

const willReturn = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Will you return to the village now?`],
    tiadeche => [Mood.neutral, `Yes. I will do as I promised.`],
    player => [Mood.neutral, `I am glad to hear this. Let us go.`],
    tiadeche => [Mood.neutral, `Not yet. I will stay here a while to catch more Karambwan.`],
    tiadeche => [Mood.neutral, `I will meet you in the village once you have helped my brothers and spoken to my father.`],
    execute(() => sonWillReturn(player)),
];

const talkOf = (player: Player): DialogueTree => {
    if (stageOf(player) < Stage.started) {
        const line = BEFORE[randomBetween(0, BEFORE.length - 1)];
        return [tiadeche => [...line]];
    }
    const { tiadeche } = stateOf(player);
    switch (tiadeche) {
        case Tiadeche.unknown:
            to(player, Tiadeche.met);
            return [player => [Mood.quiz, `Are you Tiadeche?`], tiadeche => [Mood.neutral, `I am.`], leadTo(bringsNews)];
        case Tiadeche.met:
            return bringsNews(player);
        case Tiadeche.wantsKarambwan:
            return [asks];
        case Tiadeche.caughtKarambwan:
            return [player => [Mood.quiz, `Can we return to the village now?`], leadTo(oneThingMore)];
        case Tiadeche.wantsManual:
        case Tiadeche.manualWritten:
            return isFetched(player);
        default:
            return willReturn(player);
    }
};

export const talkToTiadeche: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc, 'tiadeche', talkOf(player));
};

/** He fishes with what he was given, and his next words come once he has done; whether the player is still there to hear them. */
const fishes = async (player: Player, npc: Npc, line: string): Promise<boolean> => {
    player.sendMessage(line);
    staysPut(npc, FISHES_TICKS);
    npc.face(new Position(npc.position.x, npc.position.y + 1, npc.position.level), false);
    void activeWorld.ticks(LOWERS_POT.after).then(() => npc.exists && npc.playAnimation(LOWERS_POT.animation));
    return waitsThere(player, FISHES_TICKS);
};

const triesTheFriend = (player: Player): DialogueTree => {
    takeItems(player, gameId(RAW_KARAMBWANJI), 1);
    return [
        item => [RAW_KARAMBWANJI, `You hand over a raw Karambwanji to Tiadeche.`],
        tiadeche => [Mood.quiz, `The Holy Friend? Bwana, it is sacrilege to feed these fish to Karambwan!`],
        player => [Mood.neutral, `Just try it.`],
        boxShuts(async (player, npc) => {
            if (await fishes(player, npc, 'Tiadeche hesitates, then loads the Karambwanji in his net.')) {
                await saysMore(player, [
                    tiadeche => [Mood.angry, `This attracts many more Karambwan, but they still break free of the net.`],
                ]);
            }
        }),
    ];
};

const TRIES_THE_POT = 'Tiadeche attempts to use the Karambwan vessel.';
const handsOver: DialogueTree = [
    tiadeche => [Mood.quiz, `What is it?`],
    player => [Mood.neutral, `It has been specially constructed to catch Karambwan. Once they enter it, they cannot return..`],
];
const isUseless: DialogueTree = [tiadeche => [Mood.angry, `This vessel is useless! The Karambwan are not even interested in entering it!`]];

/** What he has of theirs, given back as the talk is over, however it ends. */
const inHisHands = new WeakMap<Player, () => void>();

/** Without bait: he hands it back, and so does whoever goes before he has. */
const triesEmptyVessel = (player: Player): DialogueTree => {
    player.removeFirstItem(VESSEL);
    const givesBack = evenIfTheyLeave(player, () => giveOrDrop(player, { itemId: gameId(VESSEL), amount: 1 }));
    inHisHands.set(player, givesBack);
    return [
        item => [VESSEL, `You hand over the Karambwan vessel to Tiadeche.`],
        ...handsOver,
        tiadeche => [Mood.neutral, `As you say, Bwana.`],
        boxShuts(async (player, npc) => {
            if (await fishes(player, npc, TRIES_THE_POT)) {
                await saysMore(player, isUseless);
            }
            givesBack();
        }),
    ];
};

const firstCatch: DialogueTree = [
    tiadeche => [Mood.happy, `Bwana! I cannot believe my eyes!`],
    tiadeche => [Mood.happy, `I, Tiadeche, who would never amount to anything, have managed to trap a Karambwan!`],
    tiadeche => [Mood.happy, `Let me offer to you my first catch as a sign of gratitude.`],
    options =>
        titled(`Accept Tiadeche's offer?`, [
            `Yes`,
            [
                leadTo(player => {
                    handsFirstCatch(player);
                    return [
                        item => [RAW_KARAMBWAN, `Tiadeche hands you his first catch!`],
                        player => [Mood.happy, `Your father would be proud.`],
                        tiadeche => [Mood.angry, `Hmph ... my father would not care.`],
                        player => [Mood.quiz, `Speaking of your father, can we make way to the village? He awaits your return.`],
                        leadTo(oneThingMore),
                    ];
                }),
            ],
            `No`,
            [
                player => [Mood.neutral, `I have no need for it, Tiadeche.`],
                player => [Mood.neutral, `We must return to the village now.`],
                leadTo(oneThingMore),
            ],
        ]),
];

const triesBaitedVessel = (player: Player): DialogueTree => {
    player.removeFirstItem(BAITED_VESSEL);
    to(player, Tiadeche.caughtKarambwan);
    return [
        item => [BAITED_VESSEL, `You hand over the Karambwan vessel to Tiadeche.`],
        ...handsOver,
        player => [Mood.neutral, `Also, it has been loaded with Karambwanji. The Karambwan will not be able to resist this bait.`],
        tiadeche => [Mood.neutral, `As you say, Bwana.`],
        boxShuts(async (player, npc) => {
            if (await fishes(player, npc, TRIES_THE_POT)) {
                await saysMore(player, firstCatch);
            }
        }),
    ];
};

const tryThisVessel: DialogueTree[number] = player => [Mood.neutral, `Tiadeche, instead of using your net, try using this vessel.`];

const forTheOffered = (player: Player, itemId: number): DialogueTree | undefined => {
    const { tiadeche } = stateOf(player);
    const isIt = (...keys: string[]): boolean => keys.some(key => gameId(key) === itemId);
    if (tiadeche === Tiadeche.manualWritten && isIt(MANUAL)) {
        return takesManual(player);
    }
    if (tiadeche !== Tiadeche.wantsKarambwan) {
        return undefined;
    }
    if (isIt(RAW_KARAMBWAN, ...COOKED)) {
        return [tiadeche => [Mood.angry, `I refuse to take your offerings. I must catch this Karambwan myself.`]];
    }
    if (isIt(RAW_KARAMBWANJI)) {
        return [
            player => [Mood.neutral, `I've been told that the Karambwan feed only on the Karambwanji. This will make good bait.`],
            leadTo(triesTheFriend),
        ];
    }
    if (isIt(VESSEL)) {
        return [tryThisVessel, leadTo(triesEmptyVessel)];
    }
    return isIt(BAITED_VESSEL) ? [tryThisVessel, leadTo(triesBaitedVessel)] : undefined;
};

export const useOnTiadeche: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const tree = forTheOffered(player, item.itemId);
    if (!tree) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    try {
        await talk(player, npc, 'tiadeche', tree);
    } finally {
        inHisHands.get(player)?.();
        inHisHands.delete(player);
    }
};
