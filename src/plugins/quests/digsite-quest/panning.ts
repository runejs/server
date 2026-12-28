import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { nearestTo } from '@plugins/quests/the-grand-tree/people';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeExactly } from '@plugins/travel/fare';
import { FINDS, givesFind, rollFind } from './finds';
import { ASKS_OF_TOOLS, ASKS_WHO_KNOWS, GUIDE, onTools } from './people';
import { EMPTY_TRAY, GOLD_TRAY, MUD_TRAY, carries, stateOf, update } from './stages';

/** The river and its guide: area_digsite.rs2 and panning_guide.rs2, with the ticks of OSRS recordings 70 and 3231. */
export const PANNING_POINT = 2363;
const PANS = { movement: 4593, sound: 'rs:sound/digsite_panning', xp: 2 };
/** Four ticks, twenty-nine times of twenty-nine. Classic's two lines ("You scrape the tray...") are Lost City's own mixing and no recording's. */
const PANS_FOR = 3;
const SEES_WITHIN = 10;

const TEAS = ['rs:cup_of_tea', 'rs:cup_of_tea:1978'];
const NETTLE_TEAS = ['rs:nettle_tea', 'rs:nettle_tea:4240'];

const asksForTea = (player: Player): DialogueTree => {
    const tea = TEAS.find(key => carries(player, key));
    const nettle = NETTLE_TEAS.find(key => carries(player, key));
    const takesTea = execute(() => {
        takeExactly(player, [tea ?? nettle!, 1]);
        update(player, { hadTea: true });
    });
    return [
        player => [Mood.neutral, `So how do I become invited then?`],
        npc => [
            Mood.neutral,
            `I'm not supposed to let people pan here unless they have permission from the authorities first. Mind you, I could let you have a go if you're willing to do me a favour.`,
        ],
        player => [Mood.quiz, `What's that?`],
        npc => [Mood.neutral, `Well, to be honest, what I would really like is... a nice cup of tea!`],
        ...(tea || nettle
            ? [
                  player => [Mood.happy, `I've some here that you can have.`],
                  takesTea,
                  tea
                      ? npc => [Mood.happy, `Ah! Lovely! You can't beat a good cuppa... You're free to pan all you want.`]
                      : npc => [Mood.neutral, `Urg! Is that what you call tea? Oh well, I suppose it will do; you can pan all you want.`],
              ]
            : [
                  player => [Mood.shock, `Tea?!`],
                  npc => [Mood.happy, `Absolutely, I'm parched!`],
                  npc => [
                      Mood.happy,
                      `If you could bring me one of those, I would be more than willing to let you pan here. I usually get some from Varrock but I'm busy at the moment.`,
                  ],
              ]),
    ];
};

const TELLS_MORE: DialogueTree = [
    options => [ASKS_OF_TOOLS, onTools(ASKS_WHO_KNOWS), `Thank you!`, [player => [Mood.neutral, `Thank you!`]]],
];

/** Its last line is Lost City's without "up in the museum storage facility", which is of the museum of 2007. */
const TEACHES: DialogueTree = [
    npc => [Mood.happy, `Hello, I am the panning guide. I'm here to teach you how to pan for gold.`],
    player => [Mood.happy, `Excellent!`],
    npc => [
        Mood.neutral,
        `Let me explain how panning works. First you need a panning tray. Use the tray in the panning points in the water and then search your tray.`,
    ],
    npc => [Mood.neutral, `If you find any gold, take it to the archaeological expert. He will calculate its value for you.`],
    ...TELLS_MORE,
];

export const talkToGuide = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'npc' }],
        [
            player => [Mood.happy, `Hello, who are you?`],
            ...(stateOf(player).hadTea
                ? TEACHES
                : [
                      npc => [
                          Mood.happy,
                          `Hello, I am the panning guide. I teach students how to pan in these waters. They're not permitted to do so until after they've had training and, of course, they must be invited to pan here too.`,
                      ],
                      ...asksForTea(player),
                  ]),
        ],
    );
};

const steps = (player: Player): DialogueTree => [
    npc => [Mood.angry, `Hey! You can't pan yet!`],
    player => [Mood.confused, `Why not?`],
    npc => [Mood.neutral, `We do not allow the uninvited to pan here.`],
    options => [
        `Okay, forget it.`,
        [
            player => [Mood.sad, `Okay, forget it.`],
            npc => [Mood.happy, `You can of course use this place when you know what you are doing...`],
            ...TELLS_MORE,
        ],
        `So how do I become invited then?`,
        asksForTea(player),
    ],
];

export const pans = async ({ player }: Pick<ObjectInteractionAction, 'player'>): Promise<void> => {
    const guide = stateOf(player).hadTea ? undefined : nearestTo(player.position, player, GUIDE, SEES_WITHIN);
    if (guide) {
        await dialogue([player, { npc: guide, key: 'npc', minds: 'no' }], steps(player));
        return;
    }
    if (!carries(player, EMPTY_TRAY)) {
        if ([MUD_TRAY, GOLD_TRAY].some(key => carries(player, key))) {
            await dialogue([player], [player => [Mood.confused, `I already have a full panning tray; perhaps I should search it first.`]]);
        } else {
            player.sendMessage('You need a panning tray to pan here!');
        }
        return;
    }
    player.playAnimation(PANS.movement);
    player.playSound(PANS.sound);
    if (!(await waitsThere(player, PANS_FOR)) || !carries(player, EMPTY_TRAY)) {
        return;
    }
    takeExactly(player, [EMPTY_TRAY, 1]);
    giveOrDrop(player, { itemId: gameId(MUD_TRAY), amount: 1 });
    player.skills.addExp('mining', PANS.xp);
    player.skills.addExp('fishing', PANS.xp);
    await dialogue([player], [item => [MUD_TRAY, `You lift the full tray from the water.`]]);
};

/** The find comes in the tick of the line, twenty-nine times of twenty-nine. */
export const searchesPan = async ({ player, itemDetails }: ItemInteractionAction): Promise<void> => {
    if (!carries(player, itemDetails.key)) {
        return;
    }
    player.sendMessage('You search the contents of the tray...');
    takeExactly(player, [itemDetails.key, 1]);
    giveOrDrop(player, { itemId: gameId(EMPTY_TRAY), amount: 1 });
    const find = rollFind(player, FINDS.panning);
    givesFind(player, find);
    await dialogue([player], [item => [find.shows ?? find.item, find.says]]);
};
