import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { inCombat, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { WOODCUTTING_SOUNDS } from '@plugins/skills/woodcutting/woodcutting.constants';
import { CRAFTING_LEVEL, DRAMEN_BRANCH, DRAMEN_STAFF, Stage, TREE_SPIRIT, WOODCUTTING_LEVEL, setStage, stageOf } from './stages';

/**
 * The Dramen tree under Entrana, the spirit that guards it, and the staff its branches make: Lost City 377's [oploc1,dramentree],
 * tree_spirit.rs2 and [opheldu,dramen_branch]; the branch and its one swing, the spirit's words and its box as on ycZSArj7FPE (6:24 to
 * 7:42) and N1KQVyVwFyA. The staff is carved without a movement.
 */
const SPIRITS_PLACE = new Position(2860, 9737, 0);
/** npc_find(…, 6, 0). */
const SPIRIT_NEAR = 6;
const SPIRIT_STAYS_TICKS = 1000;
const SPIRITS_WORDS = 'You must defeat me before touching the tree!';

/** Lost City's delay, but not its woodchop_4: SJXpaIaoze0 (13 March 2013) has the sound of any other tree with each swing. */
const CHOP_SOUND = { name: WOODCUTTING_SOUNDS.CHOP, delay: 10 };
/** p_delay(1), and then the axe stops. */
const SWING_TICKS = 2;

const spiritByTheTree = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(TREE_SPIRIT, player.instance.instanceId)
        .find(npc => npc.exists && !isDying(npc) && npc.position.distanceBetween(SPIRITS_PLACE) <= SPIRIT_NEAR);

const summonSpirit = async (player: Player): Promise<Npc> => {
    const spirit = await activeWorld.spawnNpc(TREE_SPIRIT, SPIRITS_PLACE.copy(), 'SOUTH', 0, player.instance, { respawn: false });
    void activeWorld.ticks(SPIRIT_STAYS_TICKS).then(() => {
        if (spirit.exists && !isDying(spirit)) {
            spirit.despawn();
        }
    });
    return spirit;
};

const faceTheSpirit = async (player: Player): Promise<void> => {
    const spirit = spiritByTheTree(player) ?? (await summonSpirit(player));
    spirit.say(SPIRITS_WORDS);
    // One that fights somebody already goes on with that
    if (!inCombat(spirit)) {
        turnOn(spirit, player);
    }
};

export const chopDramenTree: objectInteractionActionHandler = async ({ player }) => {
    const stage = stageOf(player);
    if (stage < Stage.spokenToShamus) {
        await dialogue([player], [text => `The tree seems to have a ominous aura to it.\nYou do not feel like chopping it down.`]);
        return;
    }
    const axe = bestAxe(player);
    if (!axe) {
        player.sendMessage('You need an axe to chop down this tree.');
        player.sendMessage('You do not have an axe which you have the woodcutting level to use.');
        return;
    }
    if (player.skills.getLevel('woodcutting') < WOODCUTTING_LEVEL) {
        player.sendMessage('You are not a high enough Woodcutting level to chop down this tree.');
        player.sendMessage(`You need a Woodcutting level of ${WOODCUTTING_LEVEL}.`);
        return;
    }
    if (stage === Stage.spokenToShamus) {
        await faceTheSpirit(player);
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have space to take a branch.");
        return;
    }
    player.playAnimation(axe.animationId);
    player.playSound(CHOP_SOUND.name, 1, CHOP_SOUND.delay);
    player.sendMessage('You cut a branch from the Dramen tree.');
    if (stage === Stage.spiritDefeated) {
        setStage(player, Stage.treeChopped);
    }
    player.giveItem(DRAMEN_BRANCH);
    await player.delayManager.applyDelay(SWING_TICKS);
    player.playAnimation(null);
};

export const spiritDied: npcDeathActionHandler = ({ killer }) => {
    if (killer && isPlayer(killer) && stageOf(killer) === Stage.spokenToShamus) {
        setStage(killer, Stage.spiritDefeated);
        void killer.showWhenFree(() => void dialogue([killer], [text => `With the Tree Spirit defeated you can now chop the tree.`]), {
            wait: 0,
        });
    }
};

export const carveStaff: itemOnItemActionHandler = ({ player }) => {
    if (player.skills.getLevel('crafting') < CRAFTING_LEVEL) {
        player.sendMessage(`You need at least level ${CRAFTING_LEVEL} Crafting to make this into a staff.`);
        return;
    }
    const slot = player.inventory.findIndex(gameId(DRAMEN_BRANCH));
    if (slot === -1) {
        return;
    }
    player.sendMessage('You carve the branch into a staff.');
    player.inventory.set(slot, { itemId: gameId(DRAMEN_STAFF), amount: 1 });
    if (stageOf(player) === Stage.treeChopped) {
        setStage(player, Stage.staffMade);
    }
};
