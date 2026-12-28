import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { Item, Stage, comesTo, stageOf } from './stages';

/** Edmond's wife, who makes the masks. RuneScape's transcript says "wardrobe" where the 435 has a cupboard. */
export const ALRENA = 'rs:alrena';
/** With the pestle and mortar, and with the mask in her hands (gasmask_application). */
const CRUSHING = 'rs:alrena:3211';
const SMEARING = 'rs:alrena:3210';
/**
 * The one grinds and the other rubs the mask, so the grinding is first. UNVERIFIED (CB-120): once round of each, which is three ticks and four; Lost
 * City has three and three between her lines in the older quest. A film would settle it.
 */
const WORK = [
    { form: CRUSHING, ticks: 3 },
    { form: SMEARING, ticks: 4 },
];

const makesMask = async (player: Player, npc: Npc): Promise<boolean> => {
    void dialogue([player], [text => `Alrena crushes the berries into a smooth paste. She then smears the paste over a strange mask.`], {
        held: true,
    });
    try {
        for (const { form, ticks } of WORK) {
            npc.transformInto(form);
            if (!(await waitsThere(player, ticks - 1))) {
                return false;
            }
        }
    } finally {
        npc.transformInto(ALRENA);
    }
    return takeOne(player, Item.dwellberries);
};

const PESTLE = 'rs:pestle_and_mortar';
const lends = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I also need to get some chocolate powder for a hangover cure for the city warder.`],
    alrena => [Mood.neutral, `Well I don't have any chocolate, but this may help.`],
    execute(() => giveOrDrop(player, { itemId: gameId(PESTLE), amount: 1 })),
    item => [PESTLE, `Alrena hands you a pestle and mortar.`],
    player => [Mood.happy, `Thanks.`],
];

/** While Bravek waits for his cure she is asked for what is still wanting. */
const forTheCure = (player: Player): DialogueTree => {
    const { inventory } = player;
    const hasChocolate = ['rs:chocolate_dust', 'rs:chocolatey_milk', Item.cure].some(item => inventory.has(item));
    const hasGrass = ['rs:snape_grass', Item.cure].some(item => inventory.has(item));
    return [
        ...(hasGrass
            ? [player => [Mood.sad, `Not yet I'm afraid.`]]
            : [
                  player => [Mood.sad, `Not yet I'm afraid, I need to find some Snape grass first, any idea where I'd find some?`],
                  alrena => [
                      Mood.neutral,
                      `It's not common round here, though I hear it's easy to find by the coast south west of Falador.`,
                  ],
                  player => [Mood.happy, `Thanks, I'll go take a look.`],
              ]),
        ...(hasChocolate || inventory.has(PESTLE) ? [] : lends(player)),
    ];
};

const answer = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        return [
            player => [Mood.neutral, `Hello Madam.`],
            alrena => [Mood.neutral, `Oh, hello there.`],
            player => [Mood.quiz, `Are you ok?`],
            alrena => [Mood.sad, `Not too bad... I've just got some troubles on my mind...`],
        ];
    }
    if (stage === Stage.started) {
        return [
            player => [Mood.neutral, `Hello, Edmond has asked me to help find your daughter.`],
            alrena => [Mood.neutral, `Yes he told me. I've begun making your special gas mask, but I need some dwellberries to finish it.`],
            ...(player.inventory.has(Item.dwellberries)
                ? [player => [Mood.happy, `Yes I've got some here.`], item => [Item.dwellberries, `You give the dwellberries to Alrena.`]]
                : [
                      player => [Mood.neutral, `I'll try to get some.`],
                      alrena => [Mood.neutral, `The best place to look is in McGrubor's Wood to the west of Seers village.`],
                  ]),
        ];
    }
    if (stage === Stage.hasMask) {
        return [
            player => [Mood.happy, `Hello Alrena.`],
            alrena => [
                Mood.happy,
                `Hello darling, I think Edmond had a good idea of how to get into West Ardougne, you should hear his idea.`,
            ],
            player => [Mood.happy, `Alright I'll go and see him now.`],
        ];
    }
    if (stage < Stage.soilIsSoft) {
        const asks: DialogueTree = [
            player => [Mood.happy, `Hello Alrena.`],
            alrena => [Mood.happy, `Hello darling, how's that tunnel coming along?`],
        ];
        // RuneScape's transcript has both for the time before the last bucket; Old School's has the shorter once the first is poured
        if (stage > Stage.softensSoil) {
            return [...asks, player => [Mood.neutral, `I just need to soften the soil a little more and then we'll start digging.`]];
        }
        return [
            ...asks,
            player => [Mood.neutral, `We're getting there.`],
            alrena => [Mood.neutral, `Well I'm sure you're quicker than Edmond.`],
            player => [Mood.neutral, `I just need to soften the soil and then we'll start digging.`],
            alrena => [Mood.neutral, `I've almost finished the spare protection mask. Come back later and it should be finished.`],
            player => [Mood.happy, `Great, thanks Alrena!`],
            alrena => [Mood.neutral, `I'll hide it in the cupboard when it's ready.`],
        ];
    }
    if (stage === Stage.soilIsSoft) {
        return [
            player => [Mood.happy, `Hello again Alrena.`],
            alrena => [Mood.neutral, `How's the tunnel going?`],
            player => [Mood.neutral, `I'm getting there.`],
            alrena => [
                Mood.shifty,
                `One of the mourners has been sniffing around asking questions about you and Edmond, you should keep an eye out for him.`,
            ],
            player => [Mood.neutral, `Ok, thanks for the warning.`],
            ...(player.hasItemOnPerson(Item.mask)
                ? []
                : [
                      alrena => [Mood.neutral, `I managed to finish the spare set of protective clothing, it's hidden in the cupboard.`],
                      player => [Mood.happy, `Great, thanks Alrena!`],
                  ]),
        ];
    }
    if (stage < Stage.openedPipe) {
        return [
            player => [Mood.happy, `Hello Alrena.`],
            alrena => [Mood.neutral, `Hi, have you managed to get through to West Ardougne?`],
            player => [Mood.sad, `Not yet, but I should be going soon.`],
            alrena => [Mood.sad, `Make sure you wear your mask while you're over there! I can't think of a worse way to die.`],
            player => [Mood.neutral, `Ok, thanks for the warning.`],
        ];
    }
    if (stage < Stage.freedElena) {
        return [
            player => [Mood.neutral, `Hello Alrena.`],
            alrena => [Mood.confused, `Hello, any word on Elena?`],
            ...(stage === Stage.hasNote
                ? forTheCure(player)
                : [
                      player => [Mood.sad, `Not yet I'm afraid.`],
                      alrena => [Mood.quiz, `Is there anything else I can do to help?`],
                      player => [Mood.neutral, `It's alright, I'll get her back soon.`],
                      alrena => [Mood.happy, `That's the spirit, dear.`],
                  ]),
        ];
    }
    return [
        alrena => [
            Mood.happy,
            `Thank you for rescuing my daughter! Elena has told me of your bravery in entering a house that could have been plague infected. I can't thank you enough!`,
        ],
    ];
};

export const talkToAlrena: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'alrena' }];
    const givesBerries = stageOf(player) === Stage.started && player.inventory.has(Item.dwellberries);
    const heard = await dialogue(speakers, answer(player));
    if (!heard || !givesBerries || stageOf(player) !== Stage.started || !(await makesMask(player, npc))) {
        return;
    }
    comesTo(player, Stage.hasMask);
    giveOrDrop(player, { itemId: gameId(Item.mask), amount: 1 });
    await dialogue(speakers, [
        alrena => [
            Mood.neutral,
            `There we go, all done. While in West Ardougne you must wear this at all times, or you could catch the plague.`,
        ],
        item => [Item.mask, `Alrena gives you the mask.`],
        alrena => [Mood.neutral, `I'll make a spare mask. I'll hide it in the cupboard in case the mourners come in.`],
    ]);
};
