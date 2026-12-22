import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { hasPaid, setPaid } from './pass';

/**
 * The way into Brimhaven Dungeon and out (Lost City 289's karam_dungeon.rs2). Each payment to Saniboch opens the door
 * once. The hand on the door, the tick before the player is inside and both landings are recorded (OSRS 90, 1102, 3275).
 */
const ENTRANCE = 'rs:object/5083';
const EXIT = 'rs:object/5084';
const HAND_ON_DOOR = 832;

const enter: objectInteractionActionHandler = async ({ player }) => {
    if (!hasPaid(player)) {
        await dialogue(
            [player, { npc: 'rs:saniboch', key: 'saniboch' }],
            [saniboch => [Mood.angry, `You can't go in there without paying!`]],
        );
        return;
    }
    player.playAnimation(HAND_ON_DOOR);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    if (player.teleport(new Position(2713, 9564, 0))) {
        setPaid(player, false);
    }
};

const leave: objectInteractionActionHandler = ({ player }) => {
    player.teleport(new Position(2745, 3152, 0));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:brimhaven_dungeon_entrance',
    hooks: [
        { type: 'object_interaction', objectIds: [ENTRANCE], options: 'enter', walkTo: true, handler: enter },
        { type: 'object_interaction', objectIds: [EXIT], options: 'leave', walkTo: true, handler: leave },
    ],
};

export default plugin;
