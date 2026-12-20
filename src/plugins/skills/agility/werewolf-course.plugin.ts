import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import * as course from '../../../../data/config/agility/werewolf-course.json';
import { CLIMBING, Glide, Sound, glide, onObstacle, pDelay, tick, walkOver } from './obstacles';

/**
 * The Werewolf agility course under Canifis (60), as OSRS was recorded running a lap (rune-js-research): the trapdoor
 * down, five stepping stones, three hurdles, a pipe, the stick the Agility Boss throws to fetch, the skull slope and
 * the deathslide, and the stick handed to an Agility Trainer for the lap's bonus. Only those who completed Creature
 * of Fenkenstrain and wear a ring of charos may go down.
 */

const WEREWOLF = 'rs:werewolf';
const BOSS = 'rs:agility_boss';
const TRAINERS = ['rs:agility_trainer', 'rs:agility_trainer:1664'];
const STICK = 'rs:stick';
/** Animations and sounds, as recorded (the 435 cache's numbers, OSRS's names). */
const Seq = { JUMP_STONES: 1604, JUMP_HURDLE: 1603, PIPE: 749, THROW_STICK: 1619, ZIPLINE_BITE: 1601, ZIPLINE_SLIDE: 1602 };
const WolfSound = { JUMP: 2461, HURDLE: 1936, BITE: 1933, SLIDE_START: 1934, SLIDE_END: 1935 };
/** Stepping stones are jumped to from the stone before, two tiles off over the water. */
const STONE_REACH = 2;
/** The deathslide's run: five tiles a tick south from the zip line, then two more. */
const SLIDE_STOPS = [9905, 9900, 9895, 9890, 9885, 9880, 9875];
const SLIDE_END = 9873;

const at = (tile: number[]) => new Position(tile[0], tile[1], tile[2] ?? 0);
const near = (player: Player, keys: string[], reach: number): Npc | undefined =>
    activeWorld.npcList.find(
        (npc): npc is Npc =>
            !!npc &&
            keys.includes(npc.key) &&
            npc.instanceId === player.instance.instanceId &&
            npc.position.level === player.position.level &&
            npc.position.withinInteractionDistance(player.position, reach),
    );

/** The way down: the quest done and the ring on, or the trapdoor stays shut. */
const trapdoor = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const allowed = questStageReached(questProgressOf(player, course.quest), 'complete') && player.isItemEquipped(gameId(course.ring));
    if (!allowed) {
        // Ours, marked: no recording or source gives the refusal
        player.sendMessage('The trapdoor will not open for you.');
        return;
    }
    player.sendMessage('The trapdoor opens...');
    const werewolf = near(player, [WEREWOLF], 3);
    if (werewolf) {
        await dialogue(
            [player, { npc: werewolf, key: 'werewolf' }],
            [
                werewolf => [
                    Emote.GENERIC,
                    'Good luck down there, my friend. Remember, to the west is the main agility course, while to the east is a skullball course.',
                ],
            ],
        );
    }
    player.sendMessage('You climb down through the trapdoor...');
    player.playAnimation(827);
    await pDelay(1);
    player.teleport(at(course.down));
    near(player, TRAINERS, 6)?.say("Don't forget to give me the stick when you're done!");
};

const ladderUp = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(828);
    await pDelay(1);
    player.teleport(at(course.up));
};

/** A stepping stone, jumped to from the one before; the first sets the Agility Boss throwing the stick. */
const steppingStone = ({ player, position }: ObjectInteractionAction) => {
    const dx = position.x - player.position.x;
    const dy = position.y - player.position.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > STONE_REACH || (dx !== 0 && dy !== 0) || (dx === 0 && dy === 0)) {
        return;
    }
    return onObstacle(player, async () => {
        const direction = dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : dx > 0 ? Glide.EAST : Glide.WEST;
        player.playSound(WolfSound.JUMP, 1, 5);
        player.playAnimation(Seq.JUMP_STONES);
        player.exactMove(new Position(position.x, position.y, position.level), 34, direction as 0 | 1 | 2 | 3, false, 12);
        player.skills.addExp('agility', course.xp.stone);
        if (dy > 0 && position.y === 9875) {
            throwStick(player);
        }
        await tick();
    });
};

/** "FETCH!!!!!": the Agility Boss throws the stick, which lands past the pipe for this player to pick up. */
const throwStick = (player: Player): void => {
    const boss = near(player, [BOSS], 10);
    if (boss) {
        boss.say('FETCH!!!!!');
        boss.playAnimation(Seq.THROW_STICK);
    }
    player.instance.spawnWorldItem({ itemId: gameId(STICK), amount: 1 }, at(course.stick), { owner: player, expires: 300 });
};

const hurdle = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y !== position.y - 1) {
        return;
    }
    return onObstacle(player, async () => {
        player.playAnimation(Seq.JUMP_HURDLE);
        player.playSound(WolfSound.HURDLE);
        const { x, y, level } = player.position;
        player.exactMove(new Position(x, y + 2, level), 50, Glide.NORTH, false, 8);
        player.skills.addExp('agility', course.xp.hurdle);
        await tick();
    });
};

const pipe = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y > position.y) {
        return;
    }
    return onObstacle(player, async () => {
        await walkOver(player, position.x - player.position.x, position.y - 1 - player.position.y);
        await pDelay(1);
        player.playAnimation({ id: Seq.PIPE, delay: 20 });
        player.playSound(Sound.SQUEEZE_IN, 1, 7);
        player.exactMove(new Position(position.x, position.y + 2, position.level), 120, Glide.NORTH, false, 24);
        near(player, TRAINERS, 6)?.say('Let the bloodlust take you!!');
        await pDelay(3);
        player.playAnimation(Seq.PIPE);
        player.playSound(Sound.SQUEEZE_IN, 1, 10);
        player.exactMove(new Position(position.x, position.y + 5, position.level), 80, Glide.NORTH);
        player.skills.addExp('agility', course.xp.pipe);
    });
};

const skullSlope = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.overrideStance(CLIMBING);
        player.playSound(Sound.CLIMBING_LOOP, 4);
        await walkOver(player, -2, 0);
        player.overrideStance(null);
        await tick();
        player.skills.addExp('agility', course.xp.slope);
    });

/** The deathslide, by the teeth: headgear off first. */
const deathslide = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.getEquippedItem('head')) {
        const trainer = near(player, TRAINERS, 8);
        if (trainer) {
            await dialogue(
                [player, { npc: trainer, key: 'trainer' }],
                [
                    trainer => [
                        Emote.GENERIC,
                        "You need to take your headgear off before you try the Deathslide, otherwise you won't be able to get a good enough grip with your teeth.",
                    ],
                ],
            );
        }
        return;
    }
    return onObstacle(player, async () => {
        player.sendMessage('You bravely cling on to the death slide by your teeth...');
        player.playAnimation(Seq.ZIPLINE_BITE);
        player.playSound(WolfSound.BITE);
        await pDelay(1);
        player.playAnimation(Seq.ZIPLINE_SLIDE);
        player.playSound(WolfSound.SLIDE_START);
        for (const y of SLIDE_STOPS) {
            player.exactMove(new Position(player.position.x, y, player.position.level), 30, Glide.SOUTH);
            await tick();
        }
        player.playSound(WolfSound.SLIDE_END);
        player.exactMove(new Position(player.position.x, SLIDE_END, player.position.level), 15, Glide.SOUTH);
        await tick();
        player.sendMessage('... and land safely on your feet.');
        player.skills.addExp('agility', course.xp.deathslide);
    });
};

/** The Agility Trainer by the ladder takes the stick for the lap's bonus (Give-Stick). */
const trainer = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (player.inventory.has(gameId(STICK))) {
        player.inventory.removeFirst(gameId(STICK));
        player.sendMessage('You give the stick to the werewolf.');
        player.skills.addExp('agility', course.xp.stick);
    }
    await dialogue([player, { npc, key: 'trainer' }], [trainer => [Emote.GENERIC, 'Remember - no stick, no agility bonus!']]);
};

const hook = (objectIds: string[], options: string, handler: (action: ObjectInteractionAction) => unknown, walkTo = true) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_werewolf_course',
    hooks: [
        hook(['rs:object/5131'], 'open', trapdoor),
        hook(['rs:object/5132'], 'climb-down', trapdoor),
        hook(['rs:object/5130'], 'climb-up', ladderUp),
        hook(['rs:object/5138'], 'jump-to', steppingStone, false),
        hook(['rs:object/5133', 'rs:object/5134', 'rs:object/5135'], 'jump', hurdle),
        hook(['rs:object/5152'], 'squeeze-through', pipe),
        hook(['rs:object/5136'], 'climb-up', skullSlope),
        hook(['rs:object/5139', 'rs:object/5140', 'rs:object/5141'], 'teeth-grip', deathslide),
        // The trainer by the ladder takes the stick (the others along the course have nothing to say but shouts)
        { type: 'npc_interaction', npcs: 'rs:agility_trainer:1664', options: 'give-stick', walkTo: true, handler: trainer },
    ],
};
