import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { speaker } from './speakers';
import { ELENA_IN_CELL, Item, Stage, comesTo, stageOf } from './stages';

/** The house with the black cross, the two mourners before it, the barrel upstairs and Elena's cell below. */

const GUARD = 'rs:mourner:3216';
const DOOR_LEAF = 2536;
const CELL_LEAF = 2527;
const GUARDS_WITHIN = 14;
/** Between one mourner's shout and the other's, and until the player slips in. */
const SHOUT_TICKS = 3;

const CHECKS = `I want to check anyway.`;
const asksForClearance = (player: Player): DialogueTree => [
    player => [Mood.quiz, `How do I get clearance?`],
    mourner => [Mood.neutral, `Well you'd need to apply to the head mourner, or I suppose Bravek the city warder.`],
    execute(() => comesTo(player, Stage.wasTurnedAway)),
    mourner => [Mood.neutral, `I wouldn't get your hopes up though.`],
];
const STAND_AWAY = `I'd stand away from there. That black cross means that house has been touched by the plague.`;
const WONT_OPEN: DialogueTree = [text => `The door won't open.\nYou notice a black cross on the door.`];
const FIRST_TIME: DialogueTree = [
    options => [
        `But I think a kidnap victim is in here.`,
        [
            player => [Mood.neutral, `But I think a kidnap victim is in here.`],
            mourner => [
                Mood.neutral,
                `Sounds unlikely, even kidnappers wouldn't go in there. Even if someone is in there, they're probably dead by now.`,
            ],
            options => [
                `Good point.`,
                [player => [Mood.neutral, `Good point.`]],
                CHECKS,
                [
                    player => [Mood.neutral, CHECKS],
                    mourner => [Mood.neutral, `You don't have clearance to go in there.`],
                    leadTo(asksForClearance),
                ],
            ],
        ],
        `I fear not a mere plague.`,
        [
            player => [Mood.neutral, `I fear not a mere plague.`],
            mourner => [Mood.neutral, `That's irrelevant. You don't have clearance to go in there.`],
            leadTo(asksForClearance),
        ],
        `Thanks for the warning.`,
        [player => [Mood.neutral, `Thanks for the warning.`]],
    ],
];

const guardsBy = ({ position, instance }: Player): Npc[] =>
    activeWorld
        .findNearbyNpcs(position, GUARDS_WITHIN, instance.instanceId)
        .filter(({ key, position: at }) => key === GUARD && at.level === position.level)
        .sort((a, b) => a.position.distanceBetween(position) - b.position.distanceBetween(position));

/**
 * The warrant shown: the one asks the other over the player's head, and neither looks at the door. The words are RuneScape's transcript's.
 *
 * UNVERIFIED (CB-120): the ticks between the two shouts. A film would settle them.
 */
const slipsIn = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const [first, second] = guardsBy(player);
    const heard = await dialogue(
        [player, first ? { npc: first, key: 'mourner' } : speaker(player, GUARD, 'mourner')],
        [
            mourner => [Mood.neutral, STAND_AWAY],
            player => [Mood.neutral, `I have a warrant from Bravek to enter here.`],
            mourner => [Mood.confused, `This is highly irregular. Please wait...`],
        ],
    );
    if (!heard) {
        return;
    }
    first?.overhead('Hay... I got someone here with a warrant from Bravek, what should we do?');
    if (!(await waitsThere(player, SHOUT_TICKS - 1))) {
        return;
    }
    second?.overhead(`Well you can't let them in...`);
    if (!(await waitsThere(player, SHOUT_TICKS - 1))) {
        return;
    }
    await walkThroughDoor(player, object, DOOR_LEAF, true);
    await dialogue([player], [text => `You wait until the mourner's back is turned and sneak into the building.`]);
};

export const opensBlackCross: objectInteractionActionHandler = async action => {
    const { player, object } = action;
    const entering = onDoorAxis(player, object);
    const stage = stageOf(player);
    if (!entering || stage >= Stage.freedElena) {
        await walkThroughDoor(player, object, DOOR_LEAF, entering);
        return;
    }
    if (stage === Stage.curedBravek && player.inventory.has(Item.warrant)) {
        await slipsIn(action);
        return;
    }
    const [guard] = guardsBy(player);
    await dialogue(
        [player, ...(guard ? [{ npc: guard, key: 'mourner' }] : [])],
        [
            ...WONT_OPEN,
            ...(guard ? [mourner => [Mood.neutral, STAND_AWAY]] : []),
            ...(guard && stage === Stage.spokeToMilli ? FIRST_TIME : []),
        ],
    );
};

/** "The barrel is empty." is recorded, of the same barrel in Varrock's sewers (OSRS 3213 t4229). */
export const searchesBarrel: objectInteractionActionHandler = async ({ player }) => {
    if (stageOf(player) !== Stage.curedBravek || player.inventory.has(Item.key)) {
        player.sendMessage('The barrel is empty.');
        return;
    }
    giveOrDrop(player, { itemId: gameId(Item.key), amount: 1 });
    await dialogue([player], [item => [Item.key, `You find a small key in the barrel.`]]);
};

const unlocksCell = async ({ player, object }: Pick<ObjectInteractionAction, 'player' | 'object'>): Promise<void> => {
    if (await dialogue([player], [text => `You unlock the door.`])) {
        await walkThroughDoor(player, object, CELL_LEAF, true);
    }
};
export const usesKeyOnCell: itemOnObjectActionHandler = async ({ player, object }) =>
    onDoorAxis(player, object) ? unlocksCell({ player, object }) : walkThroughDoor(player, object, CELL_LEAF, false);

/** From within it opens to anybody, key or none. */
export const opensCell: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (!entering || stageOf(player) >= Stage.freedElena) {
        await walkThroughDoor(player, object, CELL_LEAF, entering);
        return;
    }
    if (player.inventory.has(Item.key)) {
        await unlocksCell({ player, object });
        return;
    }
    await dialogue(
        [player, speaker(player, ELENA_IN_CELL, 'elena')],
        [
            text => `The door is locked.`,
            elena => [Mood.shock, `Hey get me out of here please!`],
            player => [Mood.sad, `I would do but I don't have a key.`],
            elena => [Mood.confused, `I think there may be one around somewhere. I'm sure I heard them stashing it somewhere.`],
            options => [
                `Have you caught the plague?`,
                [
                    player => [Mood.quiz, `Have you caught the plague?`],
                    elena => [Mood.neutral, `No, I have none of the symptoms.`],
                    player => [Mood.confused, `Strange, I was told this house was plague infected.`],
                    elena => [Mood.neutral, `I suppose that was a cover up by the kidnappers.`],
                ],
                `Ok, I'll look for it.`,
                [player => [Mood.neutral, `Ok, I'll look for it.`]],
            ],
        ],
    );
};

/** Freed as she has said her last word: from then on her cell is empty for this player. */
export const talkToPrisoner: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) >= Stage.freedElena) {
        player.sendMessage('You have already rescued Elena.');
        return;
    }
    const heard = await dialogue(
        [player, { npc, key: 'elena' }],
        [
            player => [Mood.happy, `Hi, you're free to go!\nYour kidnappers don't seem to be about right now.`],
            elena => [
                Mood.neutral,
                `Thank you, being kidnapped was so inconvenient. I was on my way back to East Ardougne with some samples, I want to see if I can diagnose a cure for this plague.`,
            ],
            player => [Mood.neutral, `Well you can leave via the manhole near the gate.`],
            elena => [
                Mood.neutral,
                `Go and see my father, I'll make sure he adequately rewards you. Now I'd better leave while I still can.`,
            ],
        ],
    );
    if (heard && stageOf(player) === Stage.curedBravek) {
        comesTo(player, Stage.freedElena);
    }
};
