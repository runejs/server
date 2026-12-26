import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dealDamage } from '@plugins/combat/core/hits';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { CAGES, SCORPIONS, Stage, stageOf } from './stages';

/** The three Kharid scorpions, and the old wall in Taverley's dungeon behind which the first hides: quest_scorpcatcher.rs2. */
const STING = 3;
const WALL_SWUNG = 1631;

export const pickUp: npcInteractionActionHandler = ({ player }) => {
    player.sendMessage('The scorpion stings you!');
    dealDamage(player, { damage: STING });
};

/** Into the cage, whatever is in it already; Lost City's list for the first forgets the cage of the first and the third. */
export const cageOn: itemOnNpcActionHandler = ({ player, npc, item }) => {
    const [held, cage] = Object.entries(CAGES).find(([, key]) => gameId(key) === item.itemId)!;
    const scorpion = SCORPIONS[npc.key];
    if (held.includes(scorpion)) {
        player.sendMessage("You've already caught this scorpion");
        return;
    }
    // Another may have been the quicker
    if (!npc.exists || player.removeFirstItem(cage) === -1) {
        return;
    }
    npc.kill();
    player.giveItem(CAGES[[...held, scorpion].sort().join('')]);
    player.sendMessage('You catch a scorpion!');
};

export const searchOldWall: objectInteractionActionHandler = async ({ player, object }) => {
    if (stageOf(player) < Stage.toldOfFirst) {
        // Recorded: OSRS 3250 t2722 and t2728
        player.sendMessage('Looks like a wall...');
        return;
    }
    player.sendMessage("You've found a secret door");
    await walkThroughDoor(player, object, WALL_SWUNG, onDoorAxis(player, object));
};
