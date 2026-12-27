import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { AttackMeans } from '@plugins/combat/core/attack-rules';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { isRangedWeapon } from '@plugins/combat/core/weapons';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { stumblesBack } from './dungeon';
import { ICE_ARROWS, Stage, WARRIOR, goesFrom, stageOf } from './stages';

/**
 * The Fire Warrior of Lesarkus, who comes at the first hand on his door: ikov_dungeon.rs2 and fire_warrior_of_leskarus.rs2. His numbers and
 * his one spell are his config's (rune-js-combat).
 */
export const WARRIORS_DOOR = 93;
const LEAF = 1532;
const STANDS_AT = new Position(2646, 9866, 0);
const DOOR = { x: 2646, y: 9870 };
const STAYS_FOR = 1000;
const NOT_CALLED_TWICE_WITHIN = 5;

/** Both rates kept, as the script sends them: there at once. */
const AT_ONCE: CameraSpeed = { base: 100, scale: 232 };
const SLOWLY: CameraSpeed = { base: 3, scale: 10 };

const SMOKE = 86;
const APPEARS = 803;
const CASTS = 711;
const BLAST = { casting: 129, travels: 130, lands: 131, height: 124, landsAt: 130 };
const Sound = { smoke: 'rs:sound/smokepuff', comes: 'rs:sound/fire_teleport', blast: 'rs:sound/fire_blast_all' } as const;

const warriorBy = (player: Player): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(player.position, NOT_CALLED_TWICE_WITHIN * 2 + 1, player.instance.instanceId)
        .find(npc => npc.key === WARRIOR && npc.exists && !isDying(npc));

const goesInTime = async (warrior: Npc): Promise<void> => {
    await schedule(STAYS_FOR);
    if (warrior.exists && !isDying(warrior)) {
        warrior.despawn();
    }
};

const isCalled = async (player: Player): Promise<Npc | null> => {
    player.instance.playGraphic(STANDS_AT, SMOKE);
    player.playSound(Sound.smoke);
    if (!(await waitsThere(player, 0))) {
        return null;
    }
    player.playSound(Sound.comes);
    const warrior = await activeWorld.spawnNpc(WARRIOR, STANDS_AT.copy(), 'NORTH', 0, player.instance, { respawn: false });
    warrior.playAnimation(APPEARS);
    void goesInTime(warrior);
    return (await waitsThere(player, 1)) ? warrior : null;
};

const blastsDoor = (player: Player, warrior: Npc): void => {
    warrior.say('Amitus! Setitii!');
    warrior.face(player.position.copy());
    warrior.playAnimation(CASTS);
    warrior.playGraphics({ id: BLAST.casting, height: 92 });
    player.playSound(Sound.blast);
    const { position: from } = warrior;
    const [dx, dy] = [DOOR.x - from.x, DOOR.y - from.y];
    for (const viewer of activeWorld.findNearbyPlayers(from, 31, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(from, dx, dy, BLAST.travels, 31, 31, BLAST.landsAt, 0, 76, 32, 128);
    }
    player.instance.playGraphic(new Position(DOOR.x, DOOR.y, 0), BLAST.lands, BLAST.height, BLAST.landsAt);
};

const willNotPass = async (player: Player): Promise<void> => {
    const { camera } = player;
    camera.moveTo({ x: 2641, y: 9868, height: 1000 }, AT_ONCE);
    camera.lookAt({ ...DOOR, height: 50 }, AT_ONCE);
    camera.lookAt({ x: STANDS_AT.x, y: STANDS_AT.y, height: 50 }, SLOWLY);
    try {
        const warrior = warriorBy(player) ?? (await isCalled(player));
        if (!warrior) {
            return;
        }
        warrior.say('You will not pass!');
        if (!(await waitsThere(player, 0))) {
            return;
        }
        blastsDoor(player, warrior);
        if (!(await waitsThere(player, 0))) {
            return;
        }
        camera.lookAt({ ...DOOR, height: 50 }, SLOWLY);
        if (!(await waitsThere(player, 1))) {
            return;
        }
        stumblesBack(player);
        await waitsThere(player, 2);
    } finally {
        camera.reset();
    }
};

export const opensWarriorsDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) >= Stage.beatWarrior) {
        await walkThroughDoor(player, object, LEAF, onDoorAxis(player, object));
        return;
    }
    await willNotPass(player);
};

export const talkToWarrior = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    let isInsulted = false;
    const tree: DialogueTree = [
        warrior => [Mood.angry, `Who dares to enter the Temple of Ikov!`],
        options => [
            `A mighty hero!`,
            [
                player => [Mood.angry, `A mighty hero!`],
                warrior => [Mood.angry, `Pathetic fool! Prepare to die!`],
                execute(() => (isInsulted = true)),
            ],
            `A humble pilgrim.`,
            [
                player => [Mood.confused, `A humble pilgrim.`],
                warrior => [Mood.happy, `I haven't seen a pilgrim for thousands of years!`],
                warrior => [Mood.angry, `Temple is closed!`],
            ],
        ],
    ];
    if ((await dialogue([player, { npc, key: 'warrior' }], tree)) && isInsulted) {
        turnOn(npc, player);
    }
};

/** Only a bow with ice arrows may be raised against him. */
export const mayAttackWarrior = (player: Player, means: AttackMeans): boolean => {
    const weapon = player.getEquippedItem('main_hand');
    return means === 'other' && !!weapon && isRangedWeapon(findItem(weapon.itemId)) && player.isItemEquipped(ICE_ARROWS);
};
export const laughsAtWeapon = async (player: Player, npc: Npc): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'warrior' }],
        [warrior => [Mood.angry, `Your puny weapons do nothing against me human! Come back when you can give me a real fight!`]],
    );
};

/** Dead, and with that the door is open to whoever did it. */
export const warriorIsKilled: npcDeathActionHandler = ({ killer }: { killer: Actor | null }) => {
    if (killer && isPlayer(killer)) {
        goesFrom(killer, Stage.pulledLever, Stage.beatWarrior);
    }
};
