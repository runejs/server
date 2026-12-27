import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { npcNearTile } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { WayUp, comesFrom, wayUpOf } from './stages';

/** What there is to see on the mountain: quest_death.rs2. */

/**
 * The danger sign by the main path: a look at the troll above it, who throws.
 *
 * UNVERIFIED (CB-106): Lost City has the camera "from osrs", and wrote down no recording. Its stone ends at 437, which no byte of the time holds;
 * Old School counts heights four times as fine, so 109 here. A film or a recording of the sign read would settle both.
 */
const FROM = { x: 2845, y: 3596, height: 1500 };
const TROLL = new Position(2851, 3598, 0);
const GLIDES = { base: 10, scale: 3 };
const THROWER = 'rs:thrower_troll:1105';
const THROWS = 1142;
const STONE_IN_HAND = 275;
const STONE = {
    graphic: 276,
    to: new Position(2842, 3595, 0),
    startHeight: 36,
    endHeight: 109,
    delay: 31,
    step: 2,
    slope: 51,
    offset: 128,
};
const THROW_SOUND = 'rs:sound/troll_with_rock_attack';
const LANDS_SOUND = 'rs:sound/rock_impact';
const LANDS_AT = 52;

export const readsDangerSign: objectInteractionActionHandler = async ({ player }) => {
    player.camera.moveTo(FROM, GLIDES);
    player.camera.lookAt({ x: TROLL.x, y: TROLL.y, height: 300 }, GLIDES);
    try {
        if (!(await waitsThere(player, 3))) {
            return;
        }
        const troll = npcNearTile(player, TROLL, THROWER, 0);
        if (!troll || isDying(troll)) {
            await waitsThere(player, 3);
            return;
        }
        troll.face(new Position(FROM.x, FROM.y, 0));
        if (!(await waitsThere(player, 1))) {
            return;
        }
        troll.playAnimation(THROWS);
        troll.playGraphics({ id: STONE_IN_HAND, delay: 0, height: 0 });
        throwsStone(player);
        player.playSound(THROW_SOUND);
        player.playSound(LANDS_SOUND, 1, LANDS_AT);
        if (await waitsThere(player, 1)) {
            player.camera.shake('x', 5, 0, 0);
            await waitsThere(player, 0);
        }
    } finally {
        player.camera.reset();
    }
};

const throwsStone = (player: Player): void => {
    const { graphic, to, startHeight, endHeight, delay, step, slope, offset } = STONE;
    const [dx, dy] = [to.x - TROLL.x, to.y - TROLL.y];
    const lands = delay + Math.max(Math.abs(dx), Math.abs(dy)) * step;
    for (const { outgoingPackets } of activeWorld.findNearbyPlayers(TROLL, 31, player.instance.instanceId)) {
        outgoingPackets.sendProjectile(TROLL, dx, dy, graphic, startHeight, endHeight, lands, 0, delay, slope, offset);
    }
};

/** Where the secret way comes out above the plateau. */
export const END_OF_THE_WAY: Area = { x: 2864, y: 3608, w: 8, h: 8, level: 0 };
export const seesThePlateau = async ({ player }: { player: Player }): Promise<void> => {
    if (wayUpOf(player) !== WayUp.hasMap) {
        return;
    }
    comesFrom(player, WayUp.hasMap, WayUp.walked);
    player.sendMessage('You can see that there are no trolls on the secret path.');
    player.sendMessage('You should go and speak to Denulth.');
    await dialogue(
        [player],
        [
            player => [
                Mood.neutral,
                `I think this is far enough, I can see Death Plateau and it looks like the trolls haven't found the path. I'd better go and tell Denulth.`,
            ],
        ],
    );
};
