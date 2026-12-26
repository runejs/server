import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { drainStat } from '@plugins/combat/core/effects';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Entrana's people, and the way through its dungeon: down the cave monk's ladder, and out by the magic door to the Wilderness.
 * The words are the OSRS wiki's Transcript:Frincos (rev 14291880), High Priest (Entrana) (15082926), Mazion (15023662) and Cave
 * monk (14289541), which Lost City 377's scripts match line for line but for Mazion, whom they lack; the moods, the ladder and
 * the door are Lost City's (cave_monk.rs2, entrana_dungeon.rs2). What the High Priest says for a quest comes with the quest.
 *
 * UNVERIFIED (MT-20): Mazion's faces, but for "I'm beyond help", which is recorded with another (OSRS 3249 t2378). A recording of
 * him would settle them.
 */
const CAVE_MONK = 'rs:cave_monk';
const SHOP = 'rs:shop/herbloreshop2';
const DUNGEON = new Position(2822, 9774, 0);
/** Where the magic door leads: deep in the Wilderness. */
const WILDERNESS = new Position(3250, 3772, 0);
/** What the evil below takes of the player's prayer, in a hundred. */
const PRAYER_LOST = 95;

const talkToFrincos: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'frincos' }],
        [
            frincos => [Mood.neutral, `Hello, how can I help you?`],
            options => [
                `What are you selling?`,
                [player => [Mood.neutral, `What are you selling?`], execute(() => (trades = true))],
                `You can't; I'm beyond help.`,
                [player => [Mood.sad, `You can't; I'm beyond help.`]],
                `I'm okay, thank you.`,
                [player => [Mood.neutral, `I'm okay, thank you.`]],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};

const talkToHighPriest: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'priest' }],
        [
            priest => [Mood.happy, `Many greetings. Welcome to our fair island.`],
            priest => [Mood.happy, `Enjoy your stay here. May it be spiritually uplifting!`],
        ],
    );
};

const offerToHighPriest = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'priest' }],
        [priest => [Mood.confused, `No thank you, I am not accepting donations for the church at this time.`]],
    );
};

const talkToMazion: npcInteractionActionHandler = async ({ player, npc }) => {
    const lines = [
        `Nice weather we're having today!`,
        `Hello ${player.username}, fine day today!`,
        `Please leave me alone, a parrot stole my banana.`,
    ];
    const line = lines[randomBetween(0, lines.length - 1)];
    await dialogue([player, { npc, key: 'mazion' }], [mazion => [Mood.neutral, line]]);
};

const warning = (risk: () => void): DialogueTree => [
    monk => [
        Mood.confused,
        `Be careful going in there! You are unarmed, and there is much evilness lurking down there! The evilness seems to block off our contact with our gods,`,
    ],
    monk => [
        Mood.confused,
        `so our prayers seem to have less effect down there. Oh, also, you won't be able to come back this way -  This ladder only goes one way!`,
    ],
    monk => [Mood.confused, `The only exit from the caves below is a portal which leads only to the deepest wilderness!`],
    options => [
        `I don't think I'm strong enough to enter then.`,
        [player => [Mood.sad, `I don't think I'm strong enough to enter then.`]],
        `Well that is a risk I will have to take.`,
        [player => [Mood.neutral, `Well that is a risk I will have to take.`], execute(risk)],
    ],
];

const talkToCaveMonk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'monk' }],
        warning(() => undefined),
    );
};

const climbDown: objectInteractionActionHandler = async ({ player, position }) => {
    const npc = activeWorld
        .findNpcsByKey(CAVE_MONK, player.instance.instanceId)
        .find(monk => monk.position.level === position.level && monk.position.distanceBetween(position) <= 5);
    if (!npc) {
        return;
    }
    let goes = false;
    await dialogue(
        [player, { npc, key: 'monk' }],
        warning(() => {
            goes = true;
        }),
    );
    if (goes) {
        player.sendMessage('You climb down the ladder.');
        player.teleport(DUNGEON);
        drainStat(player, 'prayer', 0, PRAYER_LOST);
    }
};

const throughMagicDoor: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('You feel the world around you dissolve...');
    player.teleport(WILDERNESS);
    player.face(new Position(WILDERNESS.x, WILDERNESS.y + 1, WILDERNESS.level));
};

export default {
    pluginId: 'rs:entrana',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:frincos',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToFrincos,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:high_priest',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToHighPriest,
        },
        { type: 'item_on_npc', npcs: 'rs:high_priest', walkTo: true, handler: offerToHighPriest },
        {
            type: 'npc_interaction',
            npcs: 'rs:mazion',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToMazion,
        },
        {
            type: 'npc_interaction',
            npcs: CAVE_MONK,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToCaveMonk,
        },
        { type: 'object_interaction', objectIds: 'rs:object/2408', options: 'climb-down', walkTo: true, handler: climbDown },
        { type: 'object_interaction', objectIds: 'rs:object/2407', options: 'open', walkTo: true, handler: throughMagicDoor },
    ],
};
