import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { Glide, Sound, glide, hurt, keepsFooting, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import { ShortcutSound } from '@plugins/skills/agility/shortcut-moves';

/** Mort Myre's gate and the broken bridge to the grotto, as Lost City 377 has them (quest_druidspirit.rs2). */
const NATURE_SPIRIT = 'rs:nature_spirit';
const GATE = { left: 3506, right: 3507, leftOpen: 1562, rightOpen: 1563 };
const GATE_GUARD = 1054;
const GUARD_WITHIN = 5;

/**
 * UNVERIFIED (CW-41): the gate is open to all only because Nature Spirit is not built; in 2006 its message turned away those who
 * had not begun it. Registering the quest settles it.
 */
const swampGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const entering = onDoorAxis(player, object);
    if (entering && findQuest(NATURE_SPIRIT) && !questStageReached(questProgressOf(player, NATURE_SPIRIT), 1)) {
        await dialogue(
            [player],
            [
                text =>
                    "There's a message attached to this gate, it reads:-\n" +
                    '<col=0000ff>~ Mort Myre is a dangerous Ghast infested swamp. ~\n' +
                    '<col=0000ff>~ Do not enter if you value your life. ~\n' +
                    '<col=0000ff>~ All persons wishing to enter must see Drezel. ~',
            ],
        );
        return;
    }
    // As recorded (OSRS, 1638 t1005)
    await walkThroughDoubleDoor(player, object, GATE, entering, 'rs:sound/iron_door_open');
    if (entering) {
        player.sendMessage('You walk into the gloomy atmosphere of Mort Myre.');
        return;
    }
    player.sendMessage('You skip gladly out of murky Mort Myre.');
    activeWorld.npcList
        .find(
            npc =>
                npc?.id === GATE_GUARD && npc.instance === player.instance && npc.position.distanceBetween(player.position) <= GUARD_WITHIN,
        )
        ?.say("Oh my! You're still alive!");
};

/** The gap in the bridge: its two sides, the water, and where the swamp gives a player back on each. */
const BRIDGE = 3522;
const GAP_Y = 3330;
const WATER = new Position(3439, GAP_Y, 0);
const TO_NORTH = { lands: [3440, 3331], swim: [3438, 3331], out: [3438, 3332], glide: Glide.NORTH, fall: 770 };
const TO_SOUTH = { lands: [3441, 3329], swim: [3438, 3328], out: [3438, 3327], glide: Glide.SOUTH, fall: 771 };
const LEAP = 769;
const SWIMMING = scriptedStance(773, 773, 772);
const WATERSPLASH = 68;
const XP = { over: 15, fallen: 2 };
const FALL_HURT: [number, number] = [2, 7];

const jumpGap = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        const { level } = player.position;
        const tile = ([x, y]: number[]) => new Position(x, y, level);
        const way = player.position.y < GAP_Y ? TO_NORTH : TO_SOUTH;
        await walkOverTo(player, new Position(object.x, object.y, level));
        // UNVERIFIED (CW-42): the odds and the look of a fall are Lost City 377's. A recording of one would settle it
        if (!keepsFooting(player, 60, 252)) {
            await glide(player, way.fall, 30, WATER.copy(), 58, 60, way.glide, 1);
            player.instance.playGraphic(WATER, WATERSPLASH, 0, 3);
            player.playSound(Sound.POOL_PLOP);
            player.overrideStance(SWIMMING);
            player.teleport(tile(way.swim));
            await pDelay(2);
            player.overrideStance(null);
            player.sendMessage('You nearly drown in the disgusting swamp.');
            player.teleport(tile(way.out));
            hurt(player, randomBetween(...FALL_HURT));
            player.skills.addExp('agility', XP.fallen);
            return;
        }
        await glide(player, LEAP, 30, tile(way.lands), 58, 70, way.glide, 1);
        // `jump`, two ticks after the leap begins: 97 of 97 recorded (OSRS, 101 t24551)
        player.playSound(ShortcutSound.JUMP);
        await pDelay(1);
        player.skills.addExp('agility', XP.over);
    });

const hook = (ids: number[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}`),
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:mort_myre',
    hooks: [hook([GATE.left, GATE.right], 'open', swampGate), hook([BRIDGE], 'jump', jumpGap)],
};
