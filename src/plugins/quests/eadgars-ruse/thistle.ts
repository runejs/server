import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { DropRule } from '@plugins/items/item-rules';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { HERBLORE, Item, Stage, stageOf } from './stages';

/** The troll thistle, from the mountain into the vial: eadgar_troll_thistle.rs2. Picked, dried and ground by anybody, at any time. */
export const THISTLE = 'rs:thistle';

/** Where our cache's map has a bed for it (object 3812); at four of the five it stood in recordings (358, 416, 739). */
const BEDS = [
    [2883, 3670],
    [2887, 3675],
    [2891, 3676],
    [2892, 3686],
    [2902, 3674],
] as const;

export const picksThistle: npcInteractionActionHandler = ({ player, npc }) => {
    player.sendMessage('You pick the Troll Thistle.');
    player.playSound('rs:sound/pick');
    giveOrDrop(player, { itemId: gameId(Item.thistle), amount: 1 });
    const others = BEDS.filter(([x, y]) => x !== npc.position.x || y !== npc.position.y);
    const [x, y] = others[randomBetween(0, others.length - 1)];
    npc.teleport(new Position(x, y, npc.position.level));
};

const DRIES = { animation: 897, sound: 'rs:sound/fry' };
/** As anything held over a fire, and never burnt. */
export const driesThistle: itemOnObjectActionHandler = async ({ player }) => {
    player.playAnimation(DRIES.animation);
    player.playSound(DRIES.sound);
    if ((await waitsThere(player, 1)) && takeOne(player, Item.thistle)) {
        giveOrDrop(player, { itemId: gameId(Item.driedThistle), amount: 1 });
        player.sendMessage('You dry the troll thistle over the fire.');
    }
};

export const UNFINISHED_RANARR = 'rs:unfinished_potion:99';
export const thistleInVial: itemOnItemActionHandler = ({ player }) => {
    player.sendMessage('I need to dry it over a fire first.');
};
export const driedThistleInVial: itemOnItemActionHandler = ({ player }) => {
    player.sendMessage("It's too big to fit in the vial.");
};

/** As every other potion (data/config/herblore.json); the experience is Lost City's. */
const MIXES = { animation: 363, sound: 'rs:sound/grind', xp: 77.5 };
export const mixesPotion: itemOnItemActionHandler = async ({ player }) => {
    const stage = stageOf(player);
    if (stage > Stage.needsPotion) {
        player.sendMessage("You don't need to make any more.");
        return;
    }
    if (stage < Stage.needsPotion) {
        // Lost City 289's alone (eadgar_troll_thistle.rs2): neither game's transcript has it
        await dialogue(
            [player],
            [player => [Mood.confused, `Hmmm...perhaps I shouldn't try and mix these together. It might have unpredictable results...`]],
        );
        return;
    }
    if (player.skills.getLevel('herblore') < HERBLORE) {
        await dialogue([player], [text => `You need level ${HERBLORE} Herblore to make this potion.`]);
        return;
    }
    if (player.inventory.has(UNFINISHED_RANARR) && takeOne(player, Item.groundThistle)) {
        takeOne(player, UNFINISHED_RANARR);
        giveOrDrop(player, { itemId: gameId(Item.potion), amount: 1 });
        player.playAnimation(MIXES.animation);
        player.playSound(MIXES.sound);
        player.sendMessage('You add the ground Troll Thistle to the potion.');
        player.skills.addExp('herblore', MIXES.xp);
    }
};

export const thistleWithers: DropRule = (player, item, slot) => {
    if (item.itemId !== gameId(Item.thistle) && item.itemId !== gameId(Item.driedThistle)) {
        return false;
    }
    player.inventory.remove(slot);
    player.sendMessage('The Troll Thistle withers away as soon as it hits the ground.');
    return true;
};
