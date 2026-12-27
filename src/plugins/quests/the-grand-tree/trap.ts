import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { besideThem, goesTo } from './people';
import { DEMON, GLOUGH, Stage, goesFrom } from './stages';

/**
 * Glough's trap at the foot of the ladder, and his demon: glough.rs2 and grandtree_black_demon.rs2. What he says, and that he is eleven seconds
 * on his way, are on the film iIf98JWB9JI (13 May 2007). "A spooky melody will play, the camera will zoom out and the level 172 Black Demon
 * will appear" (salmoneus.net, the same from June 2005 to December 2008), of which Lost City has no sound.
 *
 * UNVERIFIED (CQ-119): that the melody is demon_approach, by its name and its place in the 435 beside this quest's other sounds, and where in
 * the scene it begins; where the camera stands, which Lost City calls guessed. A film with the game's own sound and picture would settle it.
 */
const GLOUGH_COMES_FROM = new Position(2474, 9864, 0);
const GLOUGH_STAYS = 500;
/** The tunnel is full of them, and nobody walks through another. */
const RATS_HOLD_UP = 15;
const GLOUGH_STANDS_BACK = new Position(2490, 9862, 0);
const DEMON_COMES_AT = new Position(2479, 9867, 0);
const DEMON_STAYS = 1000;
/** Past Glough's first words, and up to the two of them. */
const DEMON_WALKS = [
    { to: new Position(2483, 9864, 0), waits: 4 },
    { to: new Position(2486, 9864, 0), waits: 2 },
];
const LETS_GO_BEYOND = 17;

const CAMERA = { x: 2476, y: 9869, height: 2000 };
/** Both rates kept, as the script sends them: there at once. */
const AT_ONCE: CameraSpeed = { base: 100, scale: 232 };
const MELODY = 'rs:sound/demon_approach';

/** Whose demon each is, and whom of Glough's household came with it. */
const demons = new WeakMap<Npc, { player: Player; glough: Npc }>();
const gloughs = new WeakMap<Player, Npc>();

/** His demon is after nobody else, and nobody else may strike it. */
export const isNotAfterYou = (player: Player, target: Actor): string | undefined =>
    isNpc(target) && target.key === DEMON && demons.get(target)?.player !== player ? `It's not after you...` : undefined;

const goes = (npc: Npc | undefined): void => {
    if (npc?.exists) {
        npc.despawn();
    }
};

const isStillAfter = (demon: Npc, player: Player): boolean => {
    const { x, y, level } = player.position;
    const away = Math.max(Math.abs(demon.position.x - x), Math.abs(demon.position.y - y));
    return player.inWorld && level === demon.position.level && player.instance === demon.instance && away <= LETS_GO_BEYOND;
};
/** For so long, and not once whom it is after has got away: the next time they come down it comes anew. */
const staysAWhile = async (demon: Npc, player: Player): Promise<void> => {
    for (let tick = 0; tick < DEMON_STAYS && demon.exists && isStillAfter(demon, player); tick++) {
        await schedule(1);
    }
    if (demon.exists && !isDying(demon)) {
        demon.despawn();
    }
};

const comesDown = async (player: Player): Promise<Npc> => {
    goes(gloughs.get(player));
    const glough = await activeWorld.spawnNpc(GLOUGH, GLOUGH_COMES_FROM.copy(), 'EAST', 0, player.instance, { respawn: false });
    gloughs.set(player, glough);
    // Nor longer than they do: whoever comes back finds one of him, not two
    const stopListening = player.onLogout(() => goes(glough));
    void schedule(GLOUGH_STAYS).then(() => {
        stopListening();
        goes(glough);
    });
    return glough;
};

const setsDemonOn = async (player: Player, glough: Npc): Promise<void> => {
    const { camera } = player;
    const { x, y } = player.position;
    void goesTo(glough, GLOUGH_STANDS_BACK).then(() => glough.exists && glough.face(DEMON_COMES_AT.copy()));
    if (!(await waitsThere(player, 2))) {
        return;
    }
    let demon: Npc | undefined;
    try {
        player.playSound(MELODY);
        camera.shake('x', 6, 6, 2);
        camera.moveTo(CAMERA, AT_ONCE);
        camera.lookAt({ x: x - 1, y: y - 1, height: 0 }, AT_ONCE);
        demon = await activeWorld.spawnNpc(DEMON, DEMON_COMES_AT.copy(), 'EAST', 0, player.instance, { respawn: false });
        demons.set(demon, { player, glough });
        void staysAWhile(demon, player);
        for (const { to, waits } of DEMON_WALKS) {
            void goesTo(demon, to);
            if (!(await waitsThere(player, waits))) {
                return;
            }
        }
    } finally {
        camera.reset();
    }
    if (demon.exists) {
        turnOn(demon, player, { leash: LETS_GO_BEYOND, besideOthers: true });
    }
};

/**
 * Whoever clicks his words away is told off, and is up on the platform again: the next time they come down he begins anew.
 *
 * UNVERIFIED (CQ-121): his line is in both games, so of August 2007; that they are moved, Old School's alone; that a blow which ends the talk does
 * the same is ours.
 */
const callsBack = async (player: Player, glough: Npc, foot: Position, platform: Position): Promise<void> => {
    const isBelow = (): boolean => player.inWorld && !isDying(player) && player.position.withinInteractionDistance(foot, LETS_GO_BEYOND);
    if (!isBelow() || !glough.exists) {
        return;
    }
    await dialogue([player, { npc: glough, key: 'glough' }], [glough => [Mood.angry, `Pay attention when I'm talking to you!`]]);
    if (isBelow()) {
        goes(glough);
        player.teleport(platform.copy());
    }
};

export const springsTrap = async (player: Player, platform: Position): Promise<void> => {
    player.sendMessage('You can hear footsteps approaching.');
    const glough = await comesDown(player);
    const foot = player.position.copy();
    const { x, y } = foot;
    const comes = goesTo(glough, new Position(x - 1, y, 0), RATS_HOLD_UP);
    if (!(await waitsThere(player, x - GLOUGH_COMES_FROM.x))) {
        return;
    }
    // At once, but for a rat in his way
    await comes;
    if (!glough.exists || !player.position.withinInteractionDistance(foot, 2)) {
        return;
    }
    // Lost City has him speak then from wherever he has come to; ours is there, however long the rats held him up
    if (!player.position.withinInteractionDistance(glough.position, 2)) {
        glough.teleport(besideThem(player));
    }
    const people = [player, { npc: glough, key: 'glough' }];
    const isHeard =
        (await dialogue(people, [
            glough => [
                Mood.angry,
                `You really are becoming a headache! Well, at least now you can die knowing you were right, it will save me having to hunt you down like all the other human filth of RuneScape!`,
            ],
            player => [Mood.angry, `You're crazy Glough!`],
            glough => [
                Mood.angry,
                `Bah! Well, soon you'll see, the gnomes are ready to fight, in three weeks this tree will be dead wood, in ten weeks it will be 30 battleships! Finally we will rid the world of the disease called humanity!`,
            ],
            player => [Mood.angry, `What makes you think I'll let you get away with it?`],
        ])) &&
        (await dialogue([player, { npc: glough, key: 'glough', minds: 'no' }], [glough => [Mood.laugh, `Fool...meet my little friend!`]]));
    if (!isHeard) {
        await callsBack(player, glough, foot, platform);
    } else if (glough.exists) {
        await setsDemonOn(player, glough);
    }
};

export const demonIsKilled: npcDeathActionHandler = ({ npc: demon }) => {
    const whose = demons.get(demon);
    if (whose) {
        goesFrom(whose.player, Stage.openedTrapdoor, Stage.beatDemon);
        goes(whose.glough);
    }
};
