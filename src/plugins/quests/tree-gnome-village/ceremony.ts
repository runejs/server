import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { goesTo, nearestTo } from '@plugins/quests/the-grand-tree/people';
import { onObstacle, tick } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { LOCAL_GNOME } from './stages';

/**
 * The orbs go back into the spirit tree. The OSRS wiki's moving picture of it (Orbs restored.gif, 14 August 2018), read picture by picture: the
 * camera swings in from the west over two ticks, "Su tana." from the two northern gnomes, "En tania." from the southern two ticks on, both once
 * more, the three orbs with the King from the eighth, and from the eleventh the tree with them on its branches, again and again. Lost City's
 * script agrees on every tick, but has no camera, no movement of the tree, and the gnomes the other way round.
 *
 * UNVERIFIED (CQ-120): that all this was so in 2006: the picture is Old School's; and that it is silent, which is Lost City's alone. A film of 2006 or 2007 would settle it.
 */
const PLAYER_STANDS = new Position(2542, 3170, 0);
const KING_STANDS = new Position(2542, 3169, 0);
const EASTWARD = 8;
/** South-east, as he stands in the picture, his three orbs turned with him (rune-js-cutscenes); the script has him look east. */
const KING_LOOKS_AT = new Position(KING_STANDS.x + EASTWARD, KING_STANDS.y - EASTWARD, 0);
const CHANTS = [
    { says: 'Su tana.', by: [new Position(2541, 3171, 0), new Position(2542, 3172, 0)] },
    { says: 'En tania.', by: [new Position(2541, 3168, 0), new Position(2542, 3167, 0)] },
];
const TIMES = 2;
const CHANTS_FOR = 2;
/** midget_chanting, midget_cast_globes and gnome_globes. */
const [CHANTING, RAISES_ORBS, ORBS_RISE] = [197, 199, 79];
const ORBS_AFTER = 20;
const ORBS_HIGH = 124;
/** entendseq: the tree with the orbs. */
const TREE = { id: 1294, at: new Position(2543, 3168, 0), holdsOrbs: 333, stirs: 332 };
const TICKS_TO_TREE = 3;
const TICKS_TO_WORDS = 4;

/** Fitted to twelve points of the picture, within two pixels or three: six people's feet, four corners of the fence and two lamps. */
const CAMERA = { x: 2534, y: 3170, height: 1140 };
const LOOKS_AT = { x: 2545, y: 3170, height: 0 };
const SWINGS: CameraSpeed = { base: 5, scale: 10 };

const looksEast = (actor: Npc | Player, { x, y, level }: Position): void => actor.face(new Position(x + EASTWARD, y, level));

const treeMoves = (player: Player, movement: number): void => {
    const { object } = activeWorld.findObjectAtLocation(player, TREE.id, TREE.at);
    if (object) {
        player.outgoingPackets.animateLocationObject(object, TREE.at, movement);
    }
};

const chants = async (player: Player): Promise<void> => {
    for (let time = 0; time < TIMES; time++) {
        for (const { says, by } of CHANTS) {
            for (const gnome of by.map(at => nearestTo(at, player, LOCAL_GNOME, 0))) {
                if (gnome) {
                    looksEast(gnome, gnome.position);
                    gnome.say(says);
                    gnome.playAnimation(CHANTING);
                }
            }
            await activeWorld.ticks(CHANTS_FOR);
        }
    }
};

/** How many hold it with the King at once: he is let go of by the last. */
const holding = new WeakMap<Npc, number>();
const holds = (king: Npc, more: 1 | -1): number => {
    const now = (holding.get(king) ?? 0) + more;
    holding.set(king, now);
    return now;
};

/** Up to the words over it. Says whether they were there to the end. */
export const holdsCeremony = async (player: Player, king: Npc): Promise<boolean> => {
    await onObstacle(player, async () => {
        const { camera } = player;
        holds(king, 1);
        try {
            camera.moveTo(CAMERA, SWINGS);
            camera.lookAt(LOOKS_AT, SWINGS);
            void goesTo(king, KING_STANDS).then(() => king.face(KING_LOOKS_AT.copy()));
            const theyStand = walkUpTo(player, PLAYER_STANDS).then(() => looksEast(player, PLAYER_STANDS));
            await Promise.all([chants(player), theyStand]);
            king.face(KING_LOOKS_AT.copy());
            king.playAnimation({ id: RAISES_ORBS, delay: ORBS_AFTER });
            king.playGraphics({ id: ORBS_RISE, height: ORBS_HIGH, delay: ORBS_AFTER });
            await activeWorld.ticks(TICKS_TO_TREE);
            treeMoves(player, TREE.holdsOrbs);
            await activeWorld.ticks(TICKS_TO_WORDS);
        } finally {
            if (!holds(king, -1)) {
                king.resumeWandering();
            }
            if (activeWorld.playerOnline(player)) {
                camera.reset();
                treeMoves(player, TREE.stirs);
            }
        }
    });
    return activeWorld.playerOnline(player);
};
