import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { understandsGhosts, understood, wail } from '@plugins/npcs/morytania/ghostspeak';
import { type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { settlePower, tokensEarned } from './power';

/**
 * The ghosts of the Ectofuntus' temple: its disciples, who tell what it is for and pay for the power produced, the one upstairs
 * who minds the bone grinder and the tomb beside it, and Necrovarus. The pay and the grinder are OSRS recordings 376's and
 * 377's, faces and all; the rest is the OSRS wiki's Transcript:Ghost disciple (rev 15058818), Transcript:Necrovarus (rev
 * 14887042) and Transcript:Ghosts Ahoy (rev 15297814). The disciples' other talk and Necrovarus' are his quest's.
 */
// UNVERIFIED (MT-40): the faces of the lines only the transcripts have, the title over their menus, and what somebody without a
// ghostspeak amulet gets at the tomb's door: here the ghosts' wail. A recording or film of each would settle them.
const DISCIPLE = 'rs:ghost_disciple';
const NECROVARUS = 'rs:necrovarus';
const TOKEN = 'rs:ecto_token';
const TOMB_DOOR = { objectIds: 'rs:object/5244', at: { x: 3656, y: 3514, level: 1 } };
const MENU = 'What would you like to say?';

type Part = 'fountain' | 'menu' | 'purpose' | 'ectoplasm' | 'bones' | 'tokens';

const pay = async (player: Player, npc: Npc): Promise<void> => {
    const asked = await dialogue([player, { npc, key: 'disciple' }], [player => [Mood.quiz, `Can I have the tokens I have earned?`]]);
    const tokens = tokensEarned(player);
    if (!asked || tokens === 0) {
        return;
    }
    if (!player.inventory.has(gameId(TOKEN)) && !player.inventory.hasSpace()) {
        await dialogue(
            [player, { npc, key: 'disciple' }],
            [
                disciple => [
                    Mood.neutral,
                    `I have ${tokens} ectotokens waiting for you mortal, but you do not have room in your inventory for them.`,
                ],
            ],
        );
        return;
    }
    settlePower(player);
    giveOrDrop(player, { itemId: gameId(TOKEN), amount: tokens });
    await dialogue([player, { npc, key: 'disciple' }], [disciple => [Mood.neutral, `Certainly, mortal. Here's ${tokens} ectotokens.`]]);
};

const aboutTheFountain: Parts<Part> = {
    fountain: goTo => [
        player => [Mood.quiz, `What is this strange fountain?`],
        disciple => [Mood.neutral, `This is the Ectofuntus, the most marvellous creation of Necrovarus, our glorious leader.`],
        goTo('menu'),
    ],
    menu: goTo => [
        options =>
            titled(MENU, [
                `What is the Ectofuntus for?`,
                [goTo('purpose')],
                `Where do I get ectoplasm from?`,
                [goTo('ectoplasm')],
                `How do I grind bones?`,
                [goTo('bones')],
                `How do I receive Ectotokens?`,
                [goTo('tokens')],
                `Thanks for your time.`,
                [player => [Mood.neutral, `Thanks for your time.`]],
            ]),
    ],
    purpose: goTo => [
        player => [Mood.quiz, `What is the Ectofuntus for?`],
        disciple => [Mood.neutral, `It provides the power to keep us ghosts from passing over into the next plane of existence.`],
        player => [Mood.quiz, `And how does it work?`],
        disciple => [
            Mood.neutral,
            `You have to pour a bucket of ectoplasm into the fountain, a pot of ground bones, and then worship at the Ectofuntus. A unit of unholy power will then be created.`,
        ],
        player => [Mood.quiz, `Can you do it yourself?`],
        disciple => [Mood.neutral, `No, we must rely upon the living, as the worship of the undead no longer holds any inherent power.`],
        player => [Mood.quiz, `Why would people waste their time helping you out?`],
        disciple => [
            Mood.neutral,
            `For every unit of power produced we will give you five Ectotokens. These tokens can be used in Port Phasmatys to purchase various services, not least of which includes access through the main toll gates.`,
        ],
        goTo('menu'),
    ],
    ectoplasm: goTo => [
        player => [Mood.quiz, `Where do I get ectoplasm from?`],
        disciple => [
            Mood.neutral,
            `Necrovarus sensed the power bubbling beneath our feet, and we delved long and deep beneath Port Phasmatys, until we found a pool of natural ectoplasm. You may find it by using the trapdoor over there.`,
        ],
        goTo('menu'),
    ],
    bones: goTo => [
        player => [Mood.quiz, `How do I grind bones?`],
        disciple => [
            Mood.neutral,
            `There is a bone grinding machine upstairs. Put bones of any type into the machine's hopper, and then turn the handle to grind them. You will need a pot to empty the machine of ground up bones.`,
        ],
        goTo('menu'),
    ],
    tokens: goTo => [
        player => [Mood.quiz, `How do I receive Ectotokens?`],
        disciple => [
            Mood.neutral,
            `We disciples keep track of how many units of power have been produced. Just talk to us once you have generated some and we will reimburse you with the correct amount of Ectotokens.`,
        ],
        player => [Mood.quiz, `How do I generate units of power?`],
        disciple => [
            Mood.neutral,
            `You have to pour a bucket of ectoplasm into the fountain and then worship at the Ectofuntus with a pot of ground bones. This will create a unit of unholy power.`,
        ],
        goTo('menu'),
    ],
};

const aboutTheGrinder: DialogueTree = [
    player => [Mood.quiz, `How do I use the bone grinder?`],
    disciple => [
        Mood.neutral,
        `Put bones of any type into the machine's hopper, and then turn the handle to grind them. You will need a pot to empty the machine of ground up bones.`,
    ],
];

const talkToDisciple = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const participants = [player, { npc, key: 'disciple' }];
    if (tokensEarned(player) > 0) {
        await pay(player, npc);
    } else if (npc.position.level === 1) {
        await dialogue(participants, aboutTheGrinder);
    } else {
        await converse(participants, aboutTheFountain, 'fountain');
    }
};

/** Necrovarus' tomb is shut to all until Ghosts Ahoy gives them its key. */
const turnAway = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const { level } = player.position;
    const disciple =
        activeWorld.npcList.find(
            npc => npc?.exists && npc.key === DISCIPLE && npc.position.level === level && npc.position.withinViewDistance(player.position),
        ) ?? DISCIPLE;
    if (!understandsGhosts(player)) {
        await wail(player, disciple);
        return;
    }
    await dialogue(
        [player, { npc: disciple, key: 'disciple' }],
        [
            disciple => [Mood.quiz, `What are you doing going in there?`],
            player => [Mood.scared, `Err, I was just curious...`],
            disciple => [
                Mood.neutral,
                `Inside that room is a coffin, inside which lie the mortal remains of our most glorious master, Necrovarus. None may enter.`,
            ],
        ],
    );
};

const THREATS = [
    `Speak to me again and I will rend the soul from your flesh.`,
    `Nobody speaks to me unless I speak to them!!!`,
    `I do not answer questions, mortal fool!!`,
    `I will answer questions when you are dead!!`,
    `You dare to speak to me??? Have you lost your wits????`,
];

const askNecrovarus = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const threat = THREATS[randomBetween(0, THREATS.length - 1)];
    const question = (words: string) => [words, [player => [Mood.quiz, words], necrovarus => [Mood.neutral, threat]]];
    await dialogue(
        [player, { npc, key: 'necrovarus' }],
        [
            options =>
                titled(MENU, [
                    ...question(`What is this place?`),
                    ...question(`What happened to everyone here?`),
                    ...question(`How do I get into the town?`),
                ]),
        ],
    );
};

/** Their quests' talk is heard before this. */
const talk = { type: 'npc_interaction', options: 'talk-to', walkTo: true, priority: -20, mayPass: true };

export default {
    pluginId: 'rs:ectofuntus_ghosts',
    hooks: [
        { ...talk, npcs: DISCIPLE, handler: understood(talkToDisciple) },
        { ...talk, npcs: NECROVARUS, handler: understood(askNecrovarus) },
        { type: 'object_interaction', ...TOMB_DOOR, options: 'open', walkTo: true, handler: turnAway },
    ],
} as ContentPlugin;
