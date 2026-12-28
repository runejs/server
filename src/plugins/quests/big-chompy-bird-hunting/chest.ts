import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { drainStat } from '@plugins/combat/core/effects';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import { Stage, goesFrom, owns, stageOf } from './stages';
import { BELLOWS } from './toads';

/** The children's chest, locked as an ogre locks: a rock on its lid. ogre_chest.rs2. */
export const Chest = { shut: 3377, open: 3378 };
const STANDS_OPEN_FOR = 50;
const REACHES_DOWN = 832;
/** UNVERIFIED (MT-90): one in three. Lost City's, whose author marks it as not known. */
const TOO_HEAVY_ONE_IN = 3;

const mayOpen = (player: Player): boolean => {
    if (stageOf(player) >= Stage.heardOfToads) {
        return true;
    }
    player.sendMessage(`Perhaps you'd better ask permission before opening this.`);
    return false;
};

export const liftsRock = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!mayOpen(player)) {
        return;
    }
    player.forceChat('Humph!');
    player.playAnimation(REACHES_DOWN);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    if (randomBetween(1, TOO_HEAVY_ONE_IN) === 1) {
        player.sendMessage('You strain to lift the huge rock off the chest...');
        if (await waitsThere(player, 1)) {
            player.sendMessage(`... but it's just too heavy for you.`);
            player.sendMessage('The experience has left you feeling temporarily weakened.');
            player.forceChat('Arrgghhhhh!');
            drainStat(player, 'strength', 1, 0);
        }
        return;
    }
    player.sendMessage('You manage to lift the huge rock off the chest.');
    player.forceChat('I guess this is what an ogre would call a locked chest.');
    goesFrom(player, Stage.heardOfToads, Stage.movedRock);
    void showStage(player.instance, object, Chest.open, STANDS_OPEN_FOR);
};

/** Open to all who stand there, but the bellows are for who may have them: in Lost City's script anybody has them of a chest another has opened. */
export const searchesChest = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!mayOpen(player)) {
        return;
    }
    player.playAnimation(REACHES_DOWN);
    if (BELLOWS.some(key => owns(player, key))) {
        player.sendMessage('You search but find nothing in the ogre chest.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage('You find some ogre bellows in the chest but do not have the space to take them.');
        return;
    }
    player.giveItem({ itemId: gameId(BELLOWS[0]), amount: 1 });
    await dialogue([player], [item => [BELLOWS[0], 'You search the chest and find a pair of ogre bellows.']]);
};
