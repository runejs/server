import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { onObstacle, walkOver } from '@plugins/skills/agility/obstacles';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { rollChop } from '@plugins/skills/woodcutting/chance';
import { AXES, CHOP_CYCLE_TICKS, TREES } from '@plugins/skills/woodcutting/woodcutting.constants';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The five vines that bar Brimhaven Dungeon. Going in takes an axe and a Woodcutting level (the OSRS wiki's, and Lost City
 * 289's karam_dungeon.rs2); going out takes neither, so that nobody is shut in. Recorded (OSRS 90, 91, 1102, 4056): the
 * line a tick after the click, the first try two ticks later and then one every four, a fresh swing after each miss, and
 * two tiles in a tick through the gap, which closes the tick after. No sound.
 *
 * UNVERIFIED (MF-52): the odds (a normal tree's), the bare hands' animation and odds on the way out, and the words of the
 * two refusals are Lost City 289's. A recording of a player without an axe, or below the level, would settle them.
 */
const VINES: Record<number, { level: number; from: [x: number, y: number] }> = {
    5103: { level: 10, from: [2691, 9564] },
    5104: { level: 27, from: [2683, 9568] },
    5105: { level: 22, from: [2672, 9499] },
    5106: { level: 34, from: [2674, 9479] },
    5107: { level: 34, from: [2693, 9482] },
};
const BARE_HANDS = 832;
const FIRST_TRY_TICKS = 2;
const GAP_TICKS = 1;
const NORMAL_TREE = TREES[0];
const BRONZE_AXE = AXES[AXES.length - 1];

const wait = (player: Player, ticks: number) => player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });

/** Opens a gap in the vines for everyone. Someone else's gap closes by itself. */
const openGap = (player: Player, vines: LandscapeObject): void => {
    const { instance } = player;
    const { mods } = instance.getTileModifications(new Position(vines.x, vines.y, vines.level));
    if (mods.hiddenObjects.some(({ objectId }) => objectId === vines.objectId)) {
        return;
    }
    instance.hideGameObject(vines);
    void schedule(GAP_TICKS).then(() => instance.showGameObject(vines));
};

const chopDown: objectInteractionActionHandler = async ({ player, object }) => {
    const { level, from } = VINES[object.objectId];
    const goingIn = player.position.x === from[0] && player.position.y === from[1];
    const axe = bestAxe(player);
    if (goingIn && !axe) {
        void player.sendMessage("To chop through the vines, you'll need an axe that you have the Woodcutting level to use.", true);
        return;
    }
    if (goingIn && player.skills.getLevel('woodcutting') < level) {
        void player.sendMessage(`You need a Woodcutting level of ${level} to hack your way through the vines.`, true);
        return;
    }
    const swing = axe?.animationId ?? BARE_HANDS;
    try {
        await wait(player, 1);
        player.sendMessage('You try to chop through the vines.');
        player.playAnimation(swing);
        await wait(player, FIRST_TRY_TICKS);
        while (!rollChop(NORMAL_TREE, axe ?? BRONZE_AXE, player.skills.getLevel('woodcutting'))) {
            player.playAnimation(swing);
            await wait(player, CHOP_CYCLE_TICKS);
        }
    } catch {
        // The player walked off or did something else
        return;
    }
    player.sendMessage('You hack your way through the vines.');
    player.playAnimation(null);
    openGap(player, object);
    const across = (at: number, vine: number) => 2 * Math.sign(vine - at);
    const { x, y } = player.position;
    await onObstacle(player, () => walkOver(player, across(x, object.x), across(y, object.y), 'run'));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:brimhaven_dungeon_vines',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: Object.keys(VINES).map(id => `rs:object/${id}`),
            options: 'chop-down',
            walkTo: true,
            scriptArriveDelay: true,
            handler: chopDown,
        },
    ],
};

export default plugin;
