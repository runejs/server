import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { bars } from '@plugins/skills/smithing/forging-constants';
import { DORICS_QUEST_JOURNAL, MATERIALS } from './journal';

/**
 * Doric's Quest as reworked on 16 January 2006, when Doric became a maker of pickaxes (2004scape still has the older
 * RuneScape Classic Doric, who makes amulets). Stages are 2004scape's `doricquest` (0, 10, then 100 complete); the
 * dialogue is the OSRS wiki's transcript of the rework without its later additions: the "Start Doric's Quest?" box,
 * and the materials-already-held shortcut (26 Jul 2018). Tip.it's guide of 12 March 2006 has the whetstone. Moods follow
 * 2004scape where its lines match.
 */
export const QUEST_ID = 'rs:dorics_quest';
const STARTED = 10;
const DORIC = 'rs:doric';
/** Doric's own anvil, smithing on which waits for the quest (2004scape's doric_anvil). */
const DORICS_ANVIL = 'rs:object/2782';
/** His whetstone (named so in the 435 cache), and what it sharpens: Devious Minds' sword (tip.it's guide, July 2006). */
const DORICS_WHETSTONE = 'rs:object/10641';
const SHARPENED = 'rs:mithril_2h_sword';
// UNVERIFIED (MF-140): which pickaxe it is, that it comes with the words, and that whoever has one already gets another: OSRS's,
// by its wiki and TSPS's recording. The words are on film; its pictures, or another film of 2006 with the pack open, would settle it.
const HIS_PICKAXE = 'rs:bronze_pickaxe';
/** How close Doric has to be to catch someone at his anvil (2004scape: npc_find within 5). */
const WATCHING_DISTANCE = 5;

const hasMaterials = (player: Player): boolean =>
    MATERIALS.every(([key, amount]) => player.inventory.findAll(gameId(key)).length >= amount);

const whereAreThey = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Where can I find those?`],
    doric => [
        Mood.neutral,
        `You'll be able to find all those ores in the rocks just inside the Dwarven Mine. Head east from here and you'll find the entrance in the side of Ice Mountain.`,
    ],
    ...(player.skills.mining.level < 15
        ? ([
              player => [Mood.sad, `But I'm not a good enough miner to get iron ore.`],
              doric => [
                  Mood.neutral,
                  `Oh well, you could practice mining until you can. Can't beat a bit of mining - it's a useful skill. Failing that, you might be able to find a more experienced adventurer to buy the iron ore off.`,
              ],
          ] as DialogueTree)
        : []),
];

const whereOrBack = (player: Player): DialogueTree => [
    options => [
        `Where can I find those?`,
        whereAreThey(player),
        `Certainly, I'll be right back!`,
        [player => [Mood.happy, `Certainly, I'll be right back!`]],
    ],
];

/** The two answers as a film of 7 September 2006 has them (umCTXiw4hZ0, 0:14); OSRS's transcript is without "the". */
const startOptions = (player: Player): DialogueTree => [
    options => [
        `Yes, I will get you the materials.`,
        [
            player => [Mood.happy, `Yes, I will get you the materials.`],
            execute(() => {
                player.setQuestProgress(QUEST_ID, STARTED);
                giveOrDrop(player, { itemId: gameId(HIS_PICKAXE), amount: 1 });
            }),
            // The pickaxe is on film: a video of 7 September 2006 (umCTXiw4hZ0, 0:17)
            doric => [
                Mood.neutral,
                `Clay is what I use more than anything, to make casts. Could you get me 6 clay, 4 copper ore, and 2 iron ore, please? I could pay a little, and let you use my anvils. Take this pickaxe with you just in case you need it.`,
            ],
            ...whereOrBack(player),
        ],
        `No, hitting rocks is for the boring people, sorry.`,
        [
            player => [Mood.bored, `No, hitting rocks is for the boring people, sorry.`],
            doric => [Mood.confused, `That is your choice. Nice to meet you anyway.`],
        ],
    ],
];

const notStarted = (player: Player): DialogueTree => [
    doric => [Mood.quiz, `Hello traveller, what brings you to my humble smithy?`],
    options => [
        `I wanted to use your anvils.`,
        [
            player => [Mood.neutral, `I wanted to use your anvils.`],
            doric => [
                Mood.neutral,
                `My anvils get enough work with my own use. I make pickaxes, and it takes a lot of hard work. If you could get me some more materials, then I could let you use them.`,
            ],
            ...startOptions(player),
        ],
        `I want to use your whetstone.`,
        [
            player => [Mood.neutral, `I wanted to use your whetstone.`],
            doric => [
                Mood.neutral,
                `The whetstone is for more advanced smithing, but I could let you use it as well as my anvils if you could get me some more materials.`,
            ],
            ...startOptions(player),
        ],
        `Mind your own business, shortstuff!`,
        [
            player => [Mood.angry, `Mind your own business, shortstuff!`],
            doric => [
                Mood.angry,
                `How nice to meet someone with such pleasant manners. Do come again when you need to shout at someone smaller than you!`,
            ],
        ],
        `I was just checking out the landscape.`,
        [
            player => [Mood.neutral, `I was just checking out the landscape.`],
            doric => [
                Mood.happy,
                `Hope you like it. I do enjoy the solitude of my little home. If you get time, please say hi to my friends in the Dwarven Mine.`,
            ],
            options => [
                `Dwarven Mine?`,
                [
                    player => [Mood.quiz, `Dwarven Mine?`],
                    doric => [
                        Mood.happy,
                        `Yep, the entrance is in the side of Ice Mountain just to the east of here. They're a friendly bunch. Stop in at Nurmof's store and buy one of my pickaxes!`,
                    ],
                ],
                `Will do!`,
                [player => [Mood.happy, `Will do!`]],
            ],
        ],
        `What do you make here?`,
        [
            player => [Mood.quiz, `What do you make here?`],
            // UNVERIFIED (RW-1): "RuneScape", where Old School has "Gielinor": 2009scape puts its own server's name here. A film of 2006 would settle it
            doric => [Mood.happy, `I make pickaxes. I am the best maker of pickaxes in the whole of RuneScape.`],
            player => [Mood.quiz, `Do you have any to sell?`],
            doric => [Mood.neutral, `Sorry, but I've got a running order with Nurmof.`],
            options => [
                `Who's Nurmof?`,
                [
                    player => [Mood.quiz, `Who's Nurmof?`],
                    doric => [
                        Mood.neutral,
                        `Nurmof has a store over in the Dwarven Mine. You can find the entrance on the side of Ice Mountain to the east of here.`,
                    ],
                ],
                `Ah, fair enough.`,
                [player => [Mood.neutral, `Ah, fair enough.`]],
            ],
        ],
    ],
];

/** Jagex's human_dwarf_recieve and dwarf_hand_over, with the box: a recording's (OSRS, revision 240), as the TSPS project wrote it down. */
const HANDS_OVER = 3071;
const TAKES = 3072;

/**
 * Asked for the materials: handed over and paid for when all are carried (completion follows the dialogue), or a
 * reminder of what is still wanted.
 */
const materials = (player: Player, npc: Npc): { tree: DialogueTree; completes: () => boolean } => {
    let handedOver = false;
    const asked: DialogueTree = [doric => [Mood.neutral, `Have you got my materials yet, traveller?`]];
    if (!hasMaterials(player)) {
        return {
            tree: [
                ...asked,
                player => [Mood.sad, `Sorry, I don't have them all yet.`],
                doric => [Mood.neutral, `Not to worry, stick at it. Remember, I need 6 clay, 4 copper ore, and 2 iron ore.`],
                ...whereOrBack(player),
            ],
            completes: () => false,
        };
    }
    return {
        tree: [
            ...asked,
            player => [Mood.happy, `I have everything you need!`],
            doric => [
                Mood.happy,
                `Many thanks! Pass them here, please. I can spare you some coins for your trouble, and please use my anvils any time you want.`,
            ],
            execute(() => {
                player.playAnimation(HANDS_OVER);
                npc.playAnimation(TAKES);
            }),
            item => ['rs:copper_ore', `You hand the clay, copper, and iron to Doric.`],
            // Theirs until the box is clicked away, as recorded
            execute(() => {
                if (!hasMaterials(player)) {
                    return;
                }
                for (const [key, amount] of MATERIALS) {
                    for (let i = 0; i < amount; i++) {
                        player.removeFirstItem(gameId(key));
                    }
                }
                handedOver = true;
            }),
        ],
        completes: () => handedOver,
    };
};

/** After the quest (the transcript has nothing): 2004scape's doric_post_complete. */
const afterQuest: DialogueTree = [
    doric => [Mood.neutral, `Hello traveller, how is your metalworking coming along?`],
    player => [Mood.neutral, `Not too bad, thanks Doric.`],
    doric => [Mood.happy, `Good, the love of metal is a thing close to my heart.`],
];

const talk = async (player: Player, npc: Npc, tree: DialogueTree, completes: () => boolean = () => false): Promise<void> => {
    await dialogue([player, { npc, key: 'doric' }], tree);
    if (completes()) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

const talkToDoric: npcInteractionActionHandler = async ({ player, npc }) => {
    const quest = player.getQuest(QUEST_ID);
    if (quest.complete) {
        await talk(player, npc, afterQuest);
    } else if (quest.progress === STARTED) {
        const { tree, completes } = materials(player, npc);
        await talk(player, npc, tree, completes);
    } else {
        await talk(player, npc, notStarted(player));
    }
};

/**
 * Smithing on Doric's anvil before the quest is done is refused; if Doric is near he says so himself and offers the
 * quest (2004scape's oplocu doric_anvil with the rework's words).
 */
const useDoricsAnvil: itemOnObjectActionHandler = async ({ player, object }) => {
    const doric = activeWorld
        .findNpcsByKey(DORIC, player.instance.instanceId)
        .find(npc => npc.position.withinInteractionDistance(new Position(object.x, object.y, object.level), WATCHING_DISTANCE));
    if (!doric) {
        player.sendMessage("You must complete Doric's Quest to use this anvil.");
        return;
    }
    if (player.getQuest(QUEST_ID).progress === STARTED) {
        const { tree, completes } = materials(player, doric);
        await talk(player, doric, tree, completes);
        return;
    }
    await talk(player, doric, [
        doric => [
            Mood.angry,
            `Hey, who said you could use that? My anvils get enough work with my own use. I make pickaxes, and it takes a lot of hard work.`,
        ],
        options => [
            `Sorry, would it be OK if I used your anvils?`,
            [
                player => [Mood.quiz, `Sorry, would it be OK if I used your anvils?`],
                doric => [Mood.neutral, `If you could get me some more materials then I could let you use them.`],
                ...startOptions(player),
            ],
            `I didn't want to use your anvils anyway.`,
            [player => [Mood.bored, `I didn't want to use your anvils anyway.`], doric => [Mood.confused, `That is your choice.`]],
        ],
    ]);
};

/** The whetstone is his too, until the quest is done (the OSRS wiki's transcript). */
const useDoricsWhetstone: itemOnObjectActionHandler = async ({ player }) => {
    await dialogue([player], [text => `You should probably ask before using that.`]);
};

export default {
    pluginId: 'rs:dorics_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 29,
            name: "Doric's Quest",
            points: 1,
            journalHandler: DORICS_QUEST_JOURNAL,
            onComplete: {
                questCompleteWidget: {
                    title: `You have completed Doric's Quest!`,
                    rewardText: ['1300 Mining XP', '180 coins', "Use of Doric's Anvils"],
                    itemId: gameId('rs:steel_pickaxe'),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                // 2004scape: 180 coins from Doric, stat_advance(mining, 13000)
                giveRewards: (player: Player): void => {
                    giveOrDrop(player, { itemId: gameId('rs:coins'), amount: 180 });
                    player.skills.mining.addExp(1300);
                },
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: DORIC, options: 'talk-to', walkTo: true, handler: talkToDoric },
        {
            type: 'item_on_object',
            questRequirement: { questId: QUEST_ID, stages: [0, STARTED] },
            objectIds: DORICS_ANVIL,
            // What forging takes on an anvil: the bars
            itemIds: [...bars.keys()],
            walkTo: true,
            handler: useDoricsAnvil,
        },
        {
            type: 'item_on_object',
            questRequirement: { questId: QUEST_ID, stages: [0, STARTED] },
            objectIds: DORICS_WHETSTONE,
            itemIds: gameId(SHARPENED),
            walkTo: true,
            handler: useDoricsWhetstone,
        },
    ],
};
