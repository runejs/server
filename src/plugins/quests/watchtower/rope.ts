import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { showStage } from '@plugins/objects/staged-object';
import { tilesApart } from '@plugins/quests/fight-arena/stages';
import { Glide, Sound, glide, onObstacle, tick, walkOverTo } from '@plugins/skills/agility/obstacles';

/**
 * The branch across the water from Grew's island. One OSRS recording has it to the tick (3271 t3913): the rope tied, hung a tick later, swung on in the second, the words
 * and the sound in the third, and the branch bare again in the sixth. Lost City 377 has the same.
 */
export const ROPE_TREE = 2326;
const ROPE = 'rs:rope';
const HUNG = 2324;
const HANGS_FOR = 4;
const FROM = new Position(2501, 3087, 0);
const TO = new Position(2505, 3087, 0);
const Seq = { THROWS_ROPE: 775, SWINGS: 751, ROPE: 497 };
const WITHIN = 3;

export const swingsToGrew = async ({ player, object, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId !== gameId(ROPE)) {
        player.sendMessage('You see no way to do that.');
        return;
    }
    if (tilesApart(player.position, object) > WITHIN) {
        player.sendMessage('You need to be closer.');
        return;
    }
    await onObstacle(player, async () => {
        await walkOverTo(player, FROM);
        player.face(TO, false, false, false);
        player.sendMessage('You tie the rope to the tree...');
        player.playAnimation(Seq.THROWS_ROPE);
        await tick();
        if (!player.inventory.has(ROPE)) {
            return;
        }
        player.removeFirstItem(gameId(ROPE));
        void showStage(player.instance, object, HUNG, HANGS_FOR);
        await tick();
        const { object: rope } = activeWorld.findObjectAtLocation(player, HUNG, new Position(object.x, object.y, object.level));
        if (rope) {
            player.instance.animateGameObject(rope, Seq.ROPE);
        }
        await glide(player, Seq.SWINGS, 20, TO, 45, 70, Glide.EAST, 0);
        player.sendMessage('You skillfully swing across.');
        player.playSound(Sound.SWING_ACROSS);
    });
};
