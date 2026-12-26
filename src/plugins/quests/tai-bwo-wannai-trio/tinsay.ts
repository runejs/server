import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import {
    BAITED_VESSEL,
    BANANA_RUM,
    Bones,
    MANUAL,
    SANDWICH,
    SLICED_BANANA_RUM,
    STUFFED_MONKEY,
    Stage,
    Tiadeche,
    Tinsay,
    VESSEL,
    sonWillReturn,
    stageOf,
    stateOf,
    update,
} from './stages';
import { boxShuts, saysMore, staysPut, talk } from './talk';

/** Tinsay, the priest, on the island south of the village: tbwt_tinsay.rs2 and OSRS 75, t4791 to 4951. He drinks the rum (1194), where Lost City has him eat it. */
const Seq = { drinks: 1194, eats: 829, wretches: 1196, dances: 866 };
/** From the box shut to his next words: rum and sandwich, his thoughts, the bones, the vessel. */
const Ticks = { swallows: 3, thinks: 3, mutters: 3, wretches: 1, recovers: 6, sketches: 3 };
const JINGLE = 'rs:tbwt_cooking';

const BEFORE = [
    [Mood.neutral, `Braaar! Jogres!`],
    [Mood.neutral, `mmm ... Jogre bones ...`],
    [Mood.angry, `Leave me alone! Can't you see I'm a mad priest?`],
] as const;

const to = (player: Player, step: number): void => {
    if (stateOf(player).tinsay < step) {
        update(player, { tinsay: step });
    }
};

const bringsNews = (): DialogueTree => [
    player => [Mood.neutral, `Tinsay, I bring good news. Trufitus has communed with the gods -  your village is once again safe.`],
    player => [Mood.neutral, `Your father requests that you return to the village.`],
    tinsay => [Mood.neutral, `I will return only once I have repaired the tribal statue. Bones!!`],
    player => [Mood.quiz, `Where is the tribal statue?`],
    tinsay => [Mood.neutral, `Just near my father's hut.`],
    player => [Mood.angry, `But that's <col=800000>in</col> the village!`],
    tinsay => [Mood.shifty, `I know.`],
    player => [Mood.quiz, `So what are you doing here?`],
    tinsay => [Mood.shifty, `I'm ... er ... collecting materials to repair the statue with.`],
    player => [Mood.neutral, `And I suppose you want me to fetch them for you?`],
    tinsay => [Mood.happy, `Good idea! Yes!`],
    player => [Mood.shifty, `You mean you were just sitting here waiting for people to bring you things you need?`],
    tinsay => [Mood.neutral, `Yes...`],
    player => [Mood.quiz, `And you don't see anything wrong with that?`],
    tinsay => [Mood.neutral, `No...`],
    player => [Mood.neutral, `Right ... what do you need?`],
    boxShuts(async (player, npc) => {
        player.sendMessage('Tinsay pauses and then mutters to himself.');
        staysPut(npc, Ticks.mutters);
        if (await waitsThere(player, Ticks.mutters)) {
            to(player, Tinsay.wantsRum);
            await saysMore(player, [
                tinsay => [Mood.neutral, `Hmm ... I think I need banana in Karamjan rum.`],
                player => [Mood.quiz, `I see. And you're going to use this to repair the statue?`],
                tinsay => [Mood.neutral, `But of course! Bwahaha!`],
                player => [Mood.neutral, `... I'll be back later.`],
            ]);
        }
    }),
];

const howDoI = (question: string, answer: DialogueTree): [string, DialogueTree] => [
    `... ${question}?`,
    [player => [Mood.quiz, `How do I ${question}?`], ...answer, leadTo(player => asks(player))],
];

const HOW_DO_I: Record<number, [string, DialogueTree][]> = {
    [Tinsay.wantsRum]: [
        howDoI('find Karamjan rum', [tinsay => [Mood.neutral, `It's available in any respectable drinking establishment.`]]),
        howDoI('find bananas', [tinsay => [Mood.neutral, `They grow everywhere!`]]),
        howDoI('convince you to return to the village', [tinsay => [Mood.neutral, `Oblige me by fetching my drink.`]]),
    ],
    [Tinsay.wantsSandwich]: [
        howDoI('find seaweed', [tinsay => [Mood.neutral, `Try weeding the sea!`]]),
        howDoI('skin a monkey', [
            tinsay => [Mood.neutral, `Look for the zip.`],
            player => [Mood.angry, `I'm serious!`],
            tinsay => [Mood.neutral, `Well find somebody who knows how. I certainly don't.`],
        ]),
        howDoI('stuff a monkey with seaweed', [tinsay => [Mood.neutral, `You ask a monkey.`]]),
    ],
    [Tinsay.wantsBones]: [
        howDoI('burn Jogre bones', [tinsay => [Mood.neutral, `You must either be very skilled or find a way to make them super hot.`]]),
        howDoI('marinate something', [tinsay => [Mood.neutral, `You cook it in a sauce, obviously.`]]),
        howDoI('find Karambwanji', [tinsay => [Mood.neutral, `They're fish. Do I look like a fisherman?`]]),
        howDoI('end this silly quest', [tinsay => [Mood.neutral, `Patience, Bwana, patience.`]]),
    ],
};

const INSANE = ['barmy', 'kooky', 'mad', 'loopy', 'demented', 'nuts', 'daft', 'harebrained', 'crackers', 'bonkers', 'loony'];

const asks = (player: Player): DialogueTree => [
    options => [
        `How do I ...`,
        [options => (HOW_DO_I[stateOf(player).tinsay] ?? []).flat()],
        `Just how insane are you?`,
        [
            player => [Mood.quiz, `Just how insane are you?`],
            leadTo(() => {
                const word = INSANE[randomBetween(0, INSANE.length - 1)];
                // The space before the comma is Lost City's; at "mad" he is cross
                const line = `On a scale of 1 to ${word} , I'm about ${randomBetween(1, 9)}.`;
                return [tinsay => [word === 'mad' ? Mood.angry : Mood.neutral, line]];
            }),
            leadTo(asks),
        ],
        `I've heard something about an accident.`,
        [
            player => [Mood.quiz, `I've heard something about an accident.`],
            leadTo(raves),
            tinsay => [Mood.neutral, `Maurhah!! Jooooogre bones!`],
            tinsay => [Mood.neutral, `Ahem. Sorry. We don't usually talk about it.`],
            leadTo(asks),
        ],
        `I'll be back later.`,
        [player => [Mood.neutral, `I'll be back later.`]],
    ],
];

const listener = new WeakMap<Player, Npc>();
const raves = (player: Player): DialogueTree => [execute(() => listener.get(player)?.playAnimation(Seq.dances))];

const EXCUSES = [
    `Uh ... I think I left it in my other trousers.`,
    `Erm ... I think I lost it in the wash.`,
    `Actually, my pet monkey ate it.`,
];

const WANTED: Record<number, string> = {
    [Tinsay.wantsRum]: 'banana in Karamjan rum',
    [Tinsay.wantsSandwich]: 'seaweed in monkey skin sandwich',
    [Tinsay.wantsBones]: 'burnt Jogre bones marinated in Karambwanji',
};

const hasItBeenFound = (player: Player): DialogueTree => [
    tinsay => [Mood.quiz, `Have you found my ${WANTED[stateOf(player).tinsay]} yet?`],
    options => [`Yes.`, [leadTo(showsWhatThereIs)], `No.`, [player => [Mood.neutral, `No, I'm still looking.`], leadTo(asks)]],
];

/** What he makes of a thing that is not what he asked for: told so, he hands it back, or he eats it and is sorry. */
interface Wrong {
    named: string;
    says: DialogueTree;
    handsBack?: string;
}

const BURN_THEM: DialogueTree[number] = tinsay => [Mood.neutral, `You'll have to make it again. Remember to burn the Jogre bones!`];
const NOT_BURNT: DialogueTree[number] = tinsay => [Mood.angry, `That was awful! The Jogre bones were not nearly burnt enough.`];
const HARDLY_MARINATED: DialogueTree[number] = tinsay => [Mood.angry, `And the Jogre bones were hardly even marinated!`];

/** By what he waits for. In the order Lost City looks through a pack; the words on the bones, capitals, missing stops and all, are its own. */
const RIGHT: Record<number, { itemKey: string; tree: (player: Player) => DialogueTree }> = {
    [Tinsay.wantsRum]: { itemKey: SLICED_BANANA_RUM, tree: () => drinksRum },
    [Tinsay.wantsSandwich]: { itemKey: SANDWICH, tree: () => eatsSandwich },
    [Tinsay.wantsBones]: { itemKey: Bones.burntMarinated, tree: () => eatsBones },
};
const WRONG: Record<number, Record<string, Wrong>> = {
    [Tinsay.wantsRum]: {
        [BANANA_RUM]: {
            named: 'the banana stuffed into Karamjan rum.',
            says: [
                tinsay => [Mood.angry, `I can't use this - there is a banana blocking the bottle!`],
                tinsay => [Mood.neutral, `Find some way of actually getting the banana inside the bottle.`],
            ],
            handsBack: 'the Karamjan rum',
        },
    },
    [Tinsay.wantsSandwich]: {
        [STUFFED_MONKEY]: {
            named: 'the stuffed monkey.',
            says: [
                tinsay => [Mood.angry, `I can't use this - there is far too much monkey flesh in it.`],
                tinsay => [Mood.neutral, `Try to find some way of removing the monkey flesh.`],
            ],
            handsBack: 'the stuffed monkey',
        },
    },
    [Tinsay.wantsBones]: {
        [Bones.raw]: {
            named: 'the Jogre Bones',
            says: [tinsay => [Mood.neutral, `I think this needs a bit of Karambwanji. They also don't seem quite burnt enough.`]],
            handsBack: 'the Jogre bones',
        },
        [Bones.inCookedPaste]: {
            named: 'the Jogre Bones in cooked Karambwanji paste.',
            says: [NOT_BURNT, HARDLY_MARINATED, BURN_THEM],
        },
        [Bones.inRawPaste]: { named: 'the Jogre Bones in raw Karambwanji paste.', says: [NOT_BURNT, HARDLY_MARINATED, BURN_THEM] },
        [Bones.marinated]: { named: 'the Jogre Bones marinated in Karambwanji.', says: [NOT_BURNT, BURN_THEM] },
        [Bones.burnt]: {
            named: 'the burnt Jogre Bones',
            says: [tinsay => [Mood.neutral, `I think this needs a bit of Karambwanji.`]],
            handsBack: 'the burnt Jogre bones',
        },
        [Bones.burntInRawPaste]: {
            named: 'the burnt Jogre Bones in raw Karambwanji paste.',
            says: [
                tinsay => [Mood.angry, `That was awful! The Jogre bones were hardly even marinated!`],
                tinsay => [Mood.neutral, `You'll have to make it again. Remember to marinate the Jogre bones!`],
            ],
        },
        [Bones.burntInCookedPaste]: { named: 'the Jogre Bones marinated in Karambwanji.', says: [NOT_BURNT, BURN_THEM] },
    },
};

const showsWhatThereIs = (player: Player): DialogueTree => {
    const { tinsay } = stateOf(player);
    const right = RIGHT[tinsay];
    if (!right) {
        return [];
    }
    if (player.inventory.has(right.itemKey)) {
        return [player => [Mood.neutral, `Yes, I have it right here.`], leadTo(right.tree)];
    }
    const wrong = Object.entries(WRONG[tinsay]).find(([itemKey]) => player.inventory.has(itemKey));
    if (wrong) {
        return [player => [Mood.neutral, `Well, I have this.`], leadTo(player => isWrong(player, ...wrong))];
    }
    const excuse = EXCUSES[randomBetween(0, EXCUSES.length - 1)];
    return [player => [Mood.neutral, excuse], leadTo(asks)];
};

const isWrong = (player: Player, itemKey: string, { named, says, handsBack }: Wrong): DialogueTree => {
    if (player.removeFirstItem(itemKey) === -1) {
        return [];
    }
    const box: DialogueTree[number] = item => [itemKey, `You hand Tinsay ${named}`];
    if (!handsBack) {
        return [box, boxShuts((player, npc) => swallows(player, npc, Seq.eats, says))];
    }
    const givesBack = evenIfTheyLeave(player, () => giveOrDrop(player, { itemId: gameId(itemKey), amount: 1 }));
    // Whoever walks off from what he says has it back as well
    return [
        execute(() => handedOver.set(player, givesBack)),
        box,
        ...says,
        execute(() => player.sendMessage(`Tinsay hands you back ${handsBack}.`)),
    ];
};

/** What he holds in his hand while he says what is wrong with it. */
const handedOver = new WeakMap<Player, () => void>();

const swallows = async (player: Player, npc: Npc, animation: number, tree: DialogueTree): Promise<void> => {
    staysPut(npc, Ticks.swallows);
    npc.playAnimation(animation);
    if (await waitsThere(player, Ticks.swallows)) {
        await saysMore(player, tree);
    }
};

/** Takes what he asked for, and is a step further at once: the box may be walked off from. */
const takes = (itemKey: string, step: number, named: string, then: DialogueTree[number]): DialogueTree => [
    leadTo(player => {
        if (player.removeFirstItem(itemKey) === -1) {
            return [];
        }
        to(player, step);
        return [item => [itemKey, `You hand Tinsay the ${named}.`], then];
    }),
];

const needsOneMore = (): DialogueTree => [
    player => [Mood.quiz, `Can we return to the village now?`],
    tinsay => [Mood.neutral, `Not yet. I need one more thing...`],
    player => [Mood.quiz, `What is it?`],
    tinsay => [Mood.neutral, `I'm thinking...`],
    boxShuts(async (player, npc) => {
        staysPut(npc, Ticks.thinks);
        if (await waitsThere(player, Ticks.thinks)) {
            await saysMore(player, [
                tinsay => [Mood.neutral, `Seaweed ... Yes - a seaweed sandwich will do the trick.`],
                tinsay => [Mood.happy, `Aha! A seaweed in monkey skin sandwich!`],
                execute(() => to(player, Tinsay.wantsSandwich)),
                player => [Mood.quiz, `Is this really necessary?`],
                tinsay => [Mood.neutral, `Yes. Essential.`],
                player => [Mood.neutral, `I'll be back later.`],
            ]);
        }
    }),
];

const drinksRum: DialogueTree = takes(
    SLICED_BANANA_RUM,
    Tinsay.hadRum,
    'sliced bananas in Karamjan rum',
    boxShuts((player, npc) =>
        swallows(player, npc, Seq.drinks, [
            tinsay => [Mood.happy, `Yes ... that's it! Hits just the spot!`],
            player => [Mood.angry, `What? I thought you needed that for tribal statue repair!`],
            tinsay => [Mood.shifty, `I did!`],
            leadTo(needsOneMore),
        ]),
    ),
);

const needsBones = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Can we go now?`],
    tinsay => [Mood.shifty, `Erm...`],
    player => [Mood.neutral, `...`],
    tinsay => [Mood.neutral, `...`],
    player => [Mood.neutral, `...`],
    tinsay => [Mood.neutral, `...`],
    player => [Mood.neutral, `Say something!`],
    tinsay => [Mood.neutral, `No!`],
    player => [Mood.sad, `Does that mean you're not coming or not saying anything?`],
    tinsay => [Mood.neutral, `I'm not coming.`],
    player => [Mood.quiz, `Why?`],
    tinsay => [Mood.neutral, `I need one more thing... I need ... Jogre bones ...`],
    player => [Mood.quiz, `Jogre bones? Why do you keep-`],
    tinsay => [Mood.neutral, `Yes ... <col=800000>burnt</col> Jogre bones.`],
    player => [Mood.shock, `... <col=800000>burnt</col> Jogre bones?? How am I-`],
    tinsay => [Mood.neutral, `Indeed. Burnt Jogre bones marinated in... Marinated in...`],
    player => [Mood.neutral, `<col=800000>Marinated???</col>`],
    execute(() => to(player, Tinsay.wantsBones)),
    tinsay => [Mood.neutral, `Marinated in Karambwanji!`],
    player => [Mood.neutral, `...`],
    tinsay => [Mood.neutral, `Mmm ... Yes ... That will be good ...`],
    player => [Mood.neutral, `You're just going to eat it, aren't you?`],
    tinsay => [Mood.neutral, `No! Burnt Jogre bones marinated in Karambwanji are in fact essential in the trade of tribal statue repair!`],
    player => [Mood.neutral, `I'll be back ... eventually.`],
];

const eatsSandwich: DialogueTree = takes(
    SANDWICH,
    Tinsay.hadSandwich,
    'seaweed in monkey skin sandwich',
    boxShuts((player, npc) =>
        swallows(player, npc, Seq.eats, [
            tinsay => [Mood.happy, `Yes ... perfect! You really do not understand how necessary that was.`],
            leadTo(needsBones),
        ]),
    ),
);

const eatsBones: DialogueTree = takes(
    Bones.burntMarinated,
    Tinsay.done,
    'burnt Jogre bones marinated in Karambwanji',
    boxShuts(async (player, npc) => {
        staysPut(npc, Ticks.wretches + Ticks.recovers + 2);
        npc.playAnimation(Seq.eats);
        player.music.jingle(JINGLE);
        if (!(await waitsThere(player, Ticks.wretches))) {
            return;
        }
        npc.playAnimation(Seq.wretches);
        if (await waitsThere(player, Ticks.recovers)) {
            await saysMore(player, [
                tinsay => [Mood.happy, `Finally! A near lifetime of craving satisfied!`],
                player => [Mood.neutral, `I assume you're now able to repair the statue...`],
                tinsay => [Mood.happy, `Perfectly able, my friend, thanks to your ministrations!`],
                tinsay => [
                    Mood.neutral,
                    `Probably best you don't go cooking any more Karambwanji from now on, they can be a bit volatile!`,
                ],
                leadTo(willReturn),
            ]);
        }
    }),
);

const willReturn = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Will you return to the village now?`],
    tinsay => [Mood.shifty, `Must I ... ?`],
    player => [Mood.angry, `I insist - and so does your father.`],
    tinsay => [Mood.shifty, `He will not be pleased with me...`],
    player => [Mood.quiz, `Why?`],
    tinsay => [Mood.neutral, `It's complicated - we don't really talk about it.`],
    tinsay => [Mood.neutral, `Very well. I will meet you in the village once you have helped my brothers and spoken to my father.`],
    execute(() => sonWillReturn(player)),
];

const talkOf = (player: Player): DialogueTree => {
    if (stageOf(player) < Stage.started) {
        const line = BEFORE[randomBetween(0, BEFORE.length - 1)];
        return [tinsay => [...line]];
    }
    switch (stateOf(player).tinsay) {
        case Tinsay.unknown:
            to(player, Tinsay.met);
            return [tinsay => [Mood.laugh, `Braaar! Tinsay's the name!`], leadTo(bringsNews)];
        case Tinsay.met:
            return bringsNews();
        case Tinsay.hadRum:
            return needsOneMore();
        case Tinsay.hadSandwich:
            return needsBones(player);
        case Tinsay.done:
        case Tinsay.rewarded:
            return willReturn(player);
        default:
            return hasItBeenFound(player);
    }
};

/** A talk with him, after which whatever he was only looking at is the player's again. */
const talksWith = async (player: Player, npc: Npc, tree: DialogueTree): Promise<void> => {
    listener.set(player, npc);
    try {
        await talk(player, npc, 'tinsay', tree);
    } finally {
        handedOver.get(player)?.();
        handedOver.delete(player);
    }
};

export const talkToTinsay: npcInteractionActionHandler = ({ player, npc }) => talksWith(player, npc, talkOf(player));

/** The vessel to be studied, for a manual; as often as the last one is lost. */
const studies = (vessel: string, isAgain: boolean): DialogueTree => [
    isAgain
        ? player => [Mood.neutral, `I ... uh ... lost the crafting instructions. Could you write me another copy?`]
        : player => [
              Mood.neutral,
              `Your brother Tiadeche has sent me. He asks you to study this vessel and produce crafting instructions.`,
          ],
    tinsay => [Mood.neutral, `Very well - hand it over.`],
    leadTo(player => {
        if (player.removeFirstItem(vessel) === -1) {
            return [];
        }
        const writes = evenIfTheyLeave(player, () => {
            giveOrDrop(player, { itemId: gameId(MANUAL), amount: 1 });
            if (stateOf(player).tiadeche < Tiadeche.manualWritten) {
                update(player, { tiadeche: Tiadeche.manualWritten });
            }
        });
        // Whoever walks off from the box has the manual all the same
        handedOver.set(player, writes);
        return [
            item => [vessel, `You hand over the Karambwan vessel to Tinsay.`],
            boxShuts(async (player, npc) => {
                player.sendMessage('Tinsay studies it for a moment then quickly sketches some crafting instructions.');
                staysPut(npc, Ticks.sketches);
                if (await waitsThere(player, Ticks.sketches)) {
                    writes();
                    await saysMore(player, [
                        item => [MANUAL, `Tinsay hands you a Karambwan vessel crafting manual.`],
                        tinsay => [Mood.neutral, isAgain ? `Try not to lose it this time...` : `I hope that's what he wanted.`],
                    ]);
                }
            }),
        ];
    }),
];

const forTheOffered = (player: Player, itemKey: string): DialogueTree | undefined => {
    const { tinsay, tiadeche } = stateOf(player);
    if (itemKey === VESSEL || itemKey === BAITED_VESSEL) {
        if (tinsay !== Tinsay.done) {
            return [tinsay => [Mood.neutral, `You first help me, then I'll help you.`]];
        }
        return tiadeche === Tiadeche.wantsManual || tiadeche === Tiadeche.manualWritten
            ? studies(itemKey, tiadeche === Tiadeche.manualWritten)
            : undefined;
    }
    if (itemKey === RIGHT[tinsay]?.itemKey) {
        return RIGHT[tinsay].tree(player);
    }
    const wrong = WRONG[tinsay]?.[itemKey];
    return wrong && [leadTo(player => isWrong(player, itemKey, wrong))];
};

export const useOnTinsay: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const tree = forTheOffered(player, findItem(item.itemId)?.key ?? '');
    if (tree) {
        await talksWith(player, npc, tree);
    } else {
        player.sendMessage(NOTHING_INTERESTING);
    }
};
