import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { CASTS, FLAMES } from './magic';

/** What stands where the player stood: the cache's mushroom_inactive, which stands there for nothing else. */
const MUSHROOM = 9572;
const COMES_AFTER = 2;
const STAYS_FOR = 12;

/** Malignius has enough of somebody: they are a mushroom for a while, and can but mumble (OSRS 466, t1736 to t1750 and t4464 to t4478). */
export const turnsIntoMushroom = (player: Player, npc: Npc): Promise<void> =>
    onObstacle(player, async () => {
        const { instance } = player;
        const { x, y, level } = player.position;
        const mushroom = { objectId: MUSHROOM, x, y, level, type: 10, orientation: 1 } as LandscapeObject;
        const changes = (isMushroom: boolean): void => {
            player.setUnseen(isMushroom);
            instance.playGraphic(player.position.copy(), FLAMES);
            player.playSound(isMushroom ? 'rs:sound/human_into_mushroom' : 'rs:sound/mushroom_into_human');
        };

        npc.playAnimation(CASTS.movement);
        player.playSound(CASTS.sound);
        await activeWorld.ticks(COMES_AFTER);
        try {
            changes(true);
            instance.spawnGameObject(mushroom);
            // Counted from the change: the box takes ticks of its own to come
            const over = activeWorld.ticks(STAYS_FOR);
            await dialogue([player], [player => [Mood.neutral, `MMMmmph!`]], { held: true });
            await over;
        } finally {
            instance.despawnGameObject(mushroom);
            changes(false);
            player.interfaceState.closeAllSlots();
        }
    });
