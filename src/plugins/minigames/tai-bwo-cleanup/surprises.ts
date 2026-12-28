import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { showStage } from '@plugins/objects/staged-object';
import { directionOf } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * What the jungle hides (Jagex's Knowledge Base, article 1987): one of eleven, by odds Mod Ash gave for OSRS on 19 June 2025, the tuber's
 * one in a hundred being what it was before that month. Each is recorded (OSRS, captures 1858 and
 * 1102), with its line and its sound, but the rock, whose line is off a film of 13 March 2007 (BnpIKA5_dXQ), as most of the others are too.
 */
interface Creature {
    odds: number;
    /** Its look as it bursts out, where it has one of its own, and what it is from then on. */
    first?: string;
    fights: string;
    sound?: string;
    /** Heard as it sets upon the player, two ticks later: by them alone, or about it where it is `aloud`. */
    strikes?: { sound: string; aloud?: boolean };
    line: string;
}
/** Of any nest, 9 of 9 recorded. */
const BUZZES = { sound: 'tbcu_mosquito' };
const GRAVE = 'You disturb the grave of a Broodoo victim - an entity appears before you.';
const NEST = 'You disturb a giant mosquito nest.';
const CREATURES: Creature[] = [
    {
        odds: 22,
        first: 'rs:jungle_spider:2492',
        fights: 'rs:jungle_spider:2491',
        sound: 'tbcu_spider',
        line: 'A spider jumps out and attacks you.',
    },
    {
        odds: 21,
        first: 'rs:tribesman:2496',
        fights: 'rs:tribesman:2497',
        strikes: { sound: 'tbcu_tribesman', aloud: true },
        line: 'You disturb a tribesman hiding in the jungle.',
    },
    {
        odds: 21,
        first: 'rs:bush_snake:2490',
        fights: 'rs:bush_snake',
        sound: 'tbcu_snake',
        line: 'A snake strikes by surprise.',
    },
    { odds: 8, fights: 'rs:large_mosquito', strikes: BUZZES, line: NEST },
    { odds: 7, fights: 'rs:mosquito_swarm', sound: 'tbcu_mosquito_3', strikes: BUZZES, line: NEST },
    { odds: 6, fights: 'rs:mosquito_swarm:2495', sound: 'tbcu_mosquito_3', strikes: BUZZES, line: NEST },
    { odds: 4, first: 'rs:broodoo_victim:2502', fights: 'rs:broodoo_victim:2503', sound: 'tbcu_broodoo', line: GRAVE },
    { odds: 3, first: 'rs:broodoo_victim', fights: 'rs:broodoo_victim:2499', sound: 'tbcu_broodoo', line: GRAVE },
    { odds: 2, first: 'rs:broodoo_victim:2500', fights: 'rs:broodoo_victim:2501', sound: 'tbcu_broodoo', line: GRAVE },
];
/** UNVERIFIED (CW-98): how long a rock found stays before the jungle has it again. A film or a recording would settle it. */
const ROCK_STAYS = 200;
/** Ten minutes: the OSRS wiki's Gout Tuber Plant. */
const PLANT_STAYS = 1000;
const ROCK = { odds: 5, object: 9030, stays: ROCK_STAYS, sound: 'tbcu_findgem', line: 'The jungle parts to reveal a gem-rich rock.' };
const TUBER = {
    oneIn: 100,
    object: 9033,
    stays: PLANT_STAYS,
    sound: 'tbcu_tuber',
    line: 'You hack away at the remaining bush to reveal an unusual plant.',
};
const TOTAL = CREATURES.reduce((sum, { odds }) => sum + odds, ROCK.odds);

/** Started back from it, still facing it: 23 times in OSRS's capture 1858 (t17810 the first), alike to the cycle. */
const STEPS_BACK = { id: 2390, delay: 30 };
const GLIDES = { from: 34, to: 49 };
const SHOWN_FOR = 2;
const HEARD = 10;

/** Everything that comes out of the jungle, by the form it fights in: what counts as a threat to the village. */
export const THREATS = CREATURES.map(({ fights }) => fights);

const awayFrom = (player: Player, { x, y }: LandscapeObject): Position => {
    const { position } = player;
    const back = new Position(position.x + Math.sign(position.x - x), position.y + Math.sign(position.y - y), position.level);
    return player.pathfinding.canMoveTo(position, back) ? back : position;
};

/** One nobody has killed is there for fifty minutes (Mod Ash of the Broodoo's victims, 14 October 2019), and gone then, unless it is fighting. */
const LINGERS = 5000;
const LOOKS_AGAIN = 100;
const lingers = async (creature: Npc): Promise<void> => {
    for (await schedule(LINGERS); creature.exists; await schedule(LOOKS_AGAIN)) {
        if (combatStateOf(creature).target === null && !isDying(creature)) {
            creature.despawn();
        }
    }
};

const burstOut = async (player: Player, bush: LandscapeObject, { first, fights, sound, strikes, line }: Creature): Promise<void> => {
    const stoodAt = player.position.copy();
    const { instance } = player;
    player.sendMessage(line);
    if (sound) {
        player.playSound(`rs:sound/${sound}`);
    }
    player.playAnimation(STEPS_BACK);
    const back = awayFrom(player, bush);
    if (back.equals(stoodAt)) {
        player.face(stoodAt, false, false, false);
    } else {
        player.exactMove(back, GLIDES.to, directionOf(stoodAt.x - back.x, stoodAt.y - back.y), false, GLIDES.from);
    }
    const creature = await activeWorld.spawnNpc(first ?? fights, stoodAt, 'SOUTH', 0, instance, { respawn: false });
    creature.face(player);
    void lingers(creature);
    await schedule(SHOWN_FOR);
    if (creature.exists && player.inWorld) {
        if (strikes?.aloud) {
            activeWorld.playLocationSound(creature.position, instance.instanceId, `rs:sound/${strikes.sound}`, 1, HEARD, HEARD);
        } else if (strikes) {
            player.playSound(`rs:sound/${strikes.sound}`);
        }
        turnOn(creature, player, first ? { as: fights } : {});
    }
};

/** Springs what the bush hides on the player who hacked at it. */
export const surprise = async (player: Player, bush: LandscapeObject): Promise<void> => {
    const { instance } = player;
    const reveal = ({ object, stays, sound, line }: typeof ROCK | typeof TUBER): void => {
        player.sendMessage(line);
        player.playSound(`rs:sound/${sound}`);
        void showStage(instance, bush, object, stays);
    };
    if (randomBetween(1, TUBER.oneIn) === 1) {
        reveal(TUBER);
        return;
    }
    let roll = randomBetween(1, TOTAL);
    for (const creature of CREATURES) {
        roll -= creature.odds;
        if (roll <= 0) {
            await burstOut(player, bush, creature);
            return;
        }
    }
    reveal(ROCK);
};
