import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { Mood } from '@plugins/quests/mesanim';
import { showLocAs } from '@plugins/quests/personal-locs';
import { waitsThere } from '@plugins/quests/waits-there';
import { edmondSpeaker } from './speakers';
import { Item, Stage, comesTo, notesOf, stageOf } from './stages';

/** Edmond's garden, where the tunnel begins, and the cupboard in his house. */

const box = (...lines: string[]): DialogueTree => [text => lines.join('\n')];

/** human_dig, with its sound. */
const DIGS = 830;
const DIG_SOUND = 'rs:sound/digspade';
const BENDS_DOWN = 827;
export const BY_THE_MUD_PILE = new Position(2518, 9760, 0);

const TO_THE_SOUTH: DialogueTree = [
    edmond => [Mood.neutral, `I think it's the pipe to the south that comes up in West Ardougne.`],
    player => [Mood.neutral, `Alright I'll check it out.`],
    edmond => [
        Mood.neutral,
        `Once you're in the city look for a man called Jethick, he's an old friend and should help you. Send him my regards, I haven't seen him since before Elena was born.`,
    ],
    player => [Mood.happy, `Alright, thanks I will.`],
];

const goesDown = async (player: Player): Promise<boolean> => {
    player.playAnimation(BENDS_DOWN);
    if (!(await waitsThere(player, 0))) {
        return false;
    }
    player.teleport(BY_THE_MUD_PILE.copy());
    return true;
};

export const digsPatch: itemOnObjectActionHandler = async ({ player }) => {
    player.playAnimation(DIGS);
    player.playSound(DIG_SOUND);
    if (notesOf(player).tunnelIsFilled) {
        await dialogue([player], [item => [Item.spade, `The ground's been filled in and packed hard.`]]);
        return;
    }
    if (stageOf(player) < Stage.soilIsSoft) {
        await dialogue([player], [item => [Item.spade, `You dig the soil...\nThe ground is rather hard.`]]);
        return;
    }
    if (stageOf(player) > Stage.soilIsSoft) {
        await goesDown(player);
        return;
    }
    const stood = player.position.copy();
    const heard = await dialogue([player], [item => [Item.spade, `You dig deep into the soft soil...\nSuddenly it crumbles away!`]]);
    // Whoever is called away with the box still up has not dug: the soil stays soft
    if (!heard || !player.position.equals(stood) || stageOf(player) !== Stage.soilIsSoft) {
        return;
    }
    player.teleport(BY_THE_MUD_PILE.copy());
    comesTo(player, Stage.dugThrough);
    await dialogue(
        [player, edmondSpeaker(player)],
        [...box(`You fall through...`, `...you land in the sewer.`, `Edmond follows you down the hole.`), ...TO_THE_SOUTH],
    );
};

/** The hole, which is the player's own. UNVERIFIED (CB-120): the movement is the manhole's; no source has one, or a line. A film would settle it. */
export const climbsIntoHole: objectInteractionActionHandler = async ({ player }) => {
    await goesDown(player);
};

/** farming_pour_water, 160 cycles. UNVERIFIED (CB-120): that it is this one: 2009scape's alone, which has it on this patch. A film would settle it. */
const POURS = 2283;

export const pours: itemOnObjectActionHandler = async ({ player }) => {
    const stage = stageOf(player);
    if (stage < Stage.softensSoil) {
        await dialogue([player], box(`You see no reason to do that at the moment.`));
        return;
    }
    if (stage >= Stage.soilIsSoft) {
        await dialogue([player], box(`You don't need to pour any more water.`, `The soil is soft enough already.`));
        return;
    }
    const slot = player.removeFirstItem('rs:bucket_of_water');
    if (slot === -1) {
        return;
    }
    player.inventory.set(slot, { itemId: gameId('rs:bucket'), amount: 1 });
    comesTo(player, stage + 1);
    player.playAnimation(POURS);
    await dialogue(
        [player],
        box(
            `You pour water onto the soil.`,
            stage + 1 === Stage.soilIsSoft ? `The soil is now soft enough to dig into.` : `The soil softens slightly.`,
        ),
    );
};

export const CUPBOARD = { shut: 2524, open: 2525 };
const CUPBOARD_TICKS = standsFor(300);

export const opensCupboard: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: 536, sound: 'rs:sound/cupboard_open' }, () =>
        showLocAs(player, { ...object, objectId: CUPBOARD.shut }, CUPBOARD.open, CUPBOARD_TICKS),
    );
export const shutsCupboard: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: 535, sound: 'rs:sound/cupboard_close' }, () =>
        showLocAs(player, { ...object, objectId: CUPBOARD.shut }, CUPBOARD.shut),
    );

/** The spare mask Alrena hides, for whoever has none anywhere. */
export const searchesCupboard: objectInteractionActionHandler = async ({ player }) => {
    if (stageOf(player) < Stage.hasMask || player.hasItemOnPerson(Item.mask)) {
        player.sendMessage('You search the cupboard but you find nothing.');
        return;
    }
    if (player.bank.has(Item.mask)) {
        await dialogue(
            [player],
            [text => `The cupboard is empty.`, player => [Mood.neutral, `I think I've still got one of Alrena's gas masks in my bank.`]],
        );
        return;
    }
    giveOrDrop(player, { itemId: gameId(Item.mask), amount: 1 });
    await dialogue([player], [item => [Item.mask, `You find a protective mask.`]]);
};
