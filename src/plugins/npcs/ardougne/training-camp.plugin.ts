import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * King Lathas's training camp, north of East Ardougne: the crossbow guard by the ogre cage (345), the other crossbow
 * guards (346) and the camp's shop keeper (561). Their talk is Lost City 377's combat_training_camp.rs2, moods and
 * all. (The mace guard, 344, is in west-ardougne-folk.)
 *
 * UNVERIFIED (RT-1): "four children", which both games' transcripts have (Guard (Combat Training Camp)), so it is of August 2007 or
 * before, where the script has "four of our children". A film of 2006 would settle it.
 */
const OGRE_CAGE_GUARD: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    guard => [
        Mood.neutral,
        `Well hello brave warrior. These ogres have been terrorising the area, they've eaten four children this week alone.`,
    ],
    player => [Mood.angry, `Brutes!`],
    guard => [Mood.neutral, `So we decided to use them for target practice. A fair punishment.`],
    player => [Mood.neutral, `Indeed.`],
];

const CROSSBOW_GUARD: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    guard => [Mood.neutral, `Hello soldier.`],
    player => [Mood.confused, `I'm more of an adventurer really.`],
    guard => [Mood.neutral, `In this day and age we're all soldiers. No time to waste gassing, Fight! Fight! Fight!`],
];

const say =
    (tree: DialogueTree): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue([player, { npc, key: 'guard' }], tree);
    };

const shopKeeper: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'keeper' }],
        [
            player => [Mood.happy, `Hello.`],
            keeper => [Mood.neutral, `So, are you looking to buy weapons? King Lathas keeps us very well stocked.`],
            options => [
                `What do you have?`,
                [player => [Mood.quiz, `What do you have?`], keeper => [Mood.happy, `Take a look.`], execute(() => (shop = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/lathastrainingstore')?.open(player);
    }
};

export default {
    pluginId: 'rs:lathas_training_camp',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:guard:5',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: say(OGRE_CAGE_GUARD),
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:guard:6',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: say(CROSSBOW_GUARD),
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:shop_keeper:561',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: shopKeeper,
        },
    ],
};
