import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Toys that do nothing but amuse: Diango's horseys and spinning plate, and the zombie head of Halloween 2005.
 */

/** human_playhorsey_*, by colour. */
const HORSEYS: Record<string, number> = {
    'rs:toy_horsey': 918,
    'rs:toy_horsey:2522': 919,
    'rs:toy_horsey:2524': 920,
    'rs:toy_horsey:2526': 921,
};
/** In client cycles: lets the client finish a run first (Lost City 377's diango.rs2, as are the phrases). */
const HORSEY_DELAY = 20;
const HORSEY_PHRASES = ['Come-on Dobbin, we can win the race!', 'Hi-ho Silver, and away!', 'Neaahhhyyy! Giddy-up horsey!'];

const SPINNING_PLATE = 'rs:spinning_plate';
/** start_spinning_plate, stop_spinning_plate, drop_spinning_plate, and the two emotes. */
const Plate = { SPIN: 1902, PUT_DOWN: 1904, FALL: 1906, CHEER: 862, CRY: 860 };
/** Spun again every other tick, this many times in all, and cheered or cried over three ticks after (OSRS recording 3200). */
const SPINS = 11;
/** The falls out of so many plates. */
const FALLS = { of: 4, fall: 3 };
/** How long a fallen plate lies there: as long as any dropped item. */
const LIES_FOR_TICKS = 300;

const ZOMBIE_HEAD = 'rs:zombie_head';
/** hamlet_head_all and scare_kid_zombie. */
const Head = { TALK_AT: 2840, DISPLAY: 2844 };

// UNVERIFIED (MF-45): over the head is the RuneScape wiki's; Lost City 377 has the words in the chatbox. A 2006 video would
// settle it.
const playWithHorsey: itemInteractionActionHandler = ({ player, itemDetails }) => {
    player.playAnimation({ id: HORSEYS[itemDetails.key], delay: HORSEY_DELAY });
    player.forceChat(HORSEY_PHRASES[randomBetween(0, HORSEY_PHRASES.length - 1)]);
};

/**
 * The plate spins on its stick until it is put down, to a cheer, or falls and lies whole at the player's feet, to tears
 * (video yQJHN7Y-nRM, 17 April 2007: two of three fell, after some 3 and 6 seconds).
 *
 * UNVERIFIED (MF-44): the plate falls 3 times in 4, at any spin alike. In 2006 it "usually" did (the RuneScape wiki), less so
 * with Agility by an unknown amount. The odds from Jagex, or many spins filmed before March 2013, would settle it.
 */
const spinPlate: itemInteractionActionHandler = async ({ player, itemId, itemSlot }) => {
    const falls = randomBetween(1, FALLS.of) <= FALLS.fall;
    const spins = falls ? randomBetween(1, SPINS) : SPINS;
    try {
        for (let spin = 0; spin < spins; spin++) {
            player.playAnimation(Plate.SPIN);
            await player.delayManager.scriptDelay(1);
        }
        player.playAnimation(falls ? Plate.FALL : Plate.PUT_DOWN);
        if (falls && player.inventory.items[itemSlot]?.itemId === itemId) {
            player.inventory.remove(itemSlot);
            player.instance.spawnWorldItem(itemId, player.position.copy(), { owner: player, expires: LIES_FOR_TICKS });
        }
        await player.delayManager.scriptDelay(2);
    } catch {
        // The player left the world mid-spin
        return;
    }
    player.playAnimation(falls ? Plate.CRY : Plate.CHEER);
};

const talkAtHead: itemInteractionActionHandler = ({ player }) => {
    player.playAnimation(Head.TALK_AT);
    player.forceChat('Alas!');
};

const displayHead: itemInteractionActionHandler = ({ player }) => {
    player.playAnimation(Head.DISPLAY);
    player.forceChat('Mwuhahahaha!');
};

/** The five questions and what the head makes of them: the OSRS wiki's Transcript:Zombie head, which gives no faces. */
const QUESTIONS: DialogueTree = [
    options => [
        `How did you die?`,
        [
            player => [Mood.neutral, `Hey, Head?`],
            head => [Mood.neutral, `What?`],
            player => [Mood.neutral, `How did you die?`],
            head => [Mood.neutral, `I stuck my neck out for an old friend.`],
            player => [Mood.neutral, `You shouldn't get so cut up about it.`],
            head => [Mood.neutral, `Well if I keep it all bottled up I'll turn into a total head case.`],
        ],
        `What is your name?`,
        [
            player => [Mood.neutral, `Hey, Head?`],
            head => [Mood.neutral, `What?`],
            player => [Mood.neutral, `What is your name?`],
            head => [Mood.neutral, `Mumblemumblemumble...`],
            player => [Mood.neutral, `What was that?`],
            head => [Mood.neutral, `My name is Edward Cranium.`],
            player => [Mood.neutral, `Edd Cranium?`],
            player => [Mood.neutral, `Hahahahahahahahahahaha!`],
            head => [Mood.neutral, `Har har...`],
        ],
        `Can you do any tricks?`,
        [
            player => [Mood.neutral, `Hey Head?`],
            head => [Mood.neutral, `What now?`],
            player => [Mood.neutral, `Can you do any tricks?`],
            head => [Mood.neutral, `Not any more...`],
            player => [Mood.neutral, `How come?`],
            head => [
                Mood.neutral,
                `Because I used to be able to do a handstand for over an hour while juggling cannon balls with my feet...`,
            ],
            player => [Mood.neutral, `Wow, you were quite the entertainer.`],
            head => [Mood.neutral, `Yep. Now I can barely roll my eyes...`],
            player => [Mood.neutral, `I know what you can do!`],
            head => [Mood.neutral, `What?`],
            player => [Mood.neutral, `Vent...`],
            head => [Mood.neutral, `Don't even suggest it!`],
            player => [Mood.neutral, `Ok.`],
        ],
        `Want a new hat?`,
        [
            player => [Mood.neutral, `Hey, Head?`],
            head => [Mood.neutral, `Can't I rest in peace?`],
            player => [Mood.neutral, `No!`],
            player => [Mood.neutral, `Would you like a new hat?`],
            head => [Mood.neutral, `No, but could you screw a handle into the top of my head?`],
            player => [Mood.neutral, `A handle? Why?`],
            head => [Mood.neutral, `Because currently you wave me about by my hair, and it hurts!`],
        ],
        `Want to go scare some people?`,
        [
            player => [Mood.neutral, `Hey, Head?`],
            head => [Mood.neutral, `Will you ever leave me alone?`],
            player => [Mood.neutral, `No!`],
            player => [Mood.neutral, `Want to go scare some people?`],
            head => [Mood.neutral, `Let's leave it for now.`],
            player => [Mood.neutral, `All right...`],
            player => [Mood.neutral, `We'll quit while we're ahead!`],
            head => [Mood.neutral, `If I try really hard I might be able to will myself deader...`],
        ],
    ],
];

const questionHead: itemInteractionActionHandler = async ({ player }) => {
    await dialogue([player, { npc: ZOMBIE_HEAD, key: 'head' }], QUESTIONS);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:toys',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: Object.keys(HORSEYS),
            options: 'play-with',
            handler: playWithHorsey,
        },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: SPINNING_PLATE, options: 'spin', handler: spinPlate },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: ZOMBIE_HEAD, options: 'talk-at', handler: talkAtHead },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: ZOMBIE_HEAD, options: 'display', handler: displayHead },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: ZOMBIE_HEAD, options: 'question', handler: questionHead },
    ],
};

export default plugin;
