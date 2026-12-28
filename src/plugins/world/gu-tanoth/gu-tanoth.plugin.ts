import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { npcNear } from '@plugins/quests/shield-of-arrav/stages';
import { Glide, Sound, glide, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The ways about Gu'Tanoth, the ogres' city, as Lost City 377 has them (quest_itwatchtower.rs2): the gate from the road, the low
 * wall to the city's south-east and the jump across the chasm from there, and the gate to the city's eastern part, from the road
 * again. Each leads back as well: what a guard asks is
 * asked of those going further in, and never of those on their way out.
 *
 * UNVERIFIED (CW-45): the guards let everyone by only because Watchtower is not built; in 2006 they wanted a relic, a rock cake and
 * a bar of gold of those doing that quest. Registering it has them turn away those who have not finished it; what one halfway
 * through may pass is for the quest to add.
 * UNVERIFIED (RT-1): how the guard asks for the toll: both games' transcripts, so of August 2007 or before; 377 has "you can pay me first".
 */
const WATCHTOWER = 'rs:watch_tower';
const turnedAway = (player: Player): boolean =>
    !!findQuest(WATCHTOWER) && !questStageReached(questProgressOf(player, WATCHTOWER), 'complete');
const guardSays = (player: Player, guard: string, text: string) =>
    dialogue([player, { npc: guard, key: 'guard' }], [guard => [Mood.angry, text]]);

const GATES = [
    {
        left: 2788,
        right: 2789,
        guard: 'rs:ogre_guard:859',
        refusal: 'Stop, creature! Only ogres and their friends allowed in this city.',
    },
    { left: 2786, right: 2787, guard: 'rs:ogre_guard:858', refusal: 'Halt! You cannot pass here.' },
];
const cityGate = ({ player, object }: ObjectInteractionAction): unknown => {
    const { left, right, guard, refusal } = GATES.find(gate => gate.left === object.objectId || gate.right === object.objectId)!;
    const entering = onDoorAxis(player, object);
    if (entering && turnedAway(player)) {
        return guardSays(player, guard, refusal);
    }
    return walkThroughDoubleDoor(player, object, { left, right, leftOpen: 1562, rightOpen: 1563 }, entering, 'rs:sound/iron_door_open');
};

const BATTLEMENT = 2832;
const STEP_OVER = 839;
const climbBattlement = ({ player, object }: ObjectInteractionAction): unknown => {
    const way = player.position.x < object.x ? 1 : -1;
    if (way > 0 && turnedAway(player)) {
        return guardSays(player, 'rs:ogre_guard:860', 'Oi! Where do you think you are going?\nYou are for the cooking pot!');
    }
    return onObstacle(player, async () => {
        await pDelay(0);
        player.sendMessage('You climb over the low wall.');
        player.playSound(Sound.CLIMB_WALL);
        const over = new Position(object.x + way, object.y, player.position.level);
        await glide(player, STEP_OVER, 30, over, 30, 90, way > 0 ? Glide.EAST : Glide.WEST, 2);
    });
};

/** The jump across the chasm: 25 Agility and the guard's 20 coins going north, and nothing coming back. */
const JUMP = { out: 2830, back: 2831, level: 25, xp: 5, guardWithin: 8 };
const NORTH_SIDE = new Position(2530, 3029, 0);
const SOUTH_SIDE = new Position(2531, 3026, 0);
const JUMP_GUARD = 'rs:ogre_guard:861';
const TOLL = 20;

const jumpOut = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.skills.getLevel('agility') < JUMP.level) {
        player.sendMessage(`You need an Agility level of ${JUMP.level} to attempt this jump.`);
        return;
    }
    const guard = npcNear(player, JUMP_GUARD, JUMP.guardWithin);
    if (guard) {
        let pays = false;
        await dialogue(
            [player, { npc: guard, key: 'guard' }],
            [
                guard => [Mood.neutral, `Oi! Little thing. If you want to cross here, you must pay me ${TOLL} gold pieces first!`],
                player => [Mood.quiz, `${TOLL} gold pieces to jump off a bridge!!?`],
                guard => [Mood.happy, "That's what I said, like it or lump it."],
                options => [
                    "Okay, I'll pay it.",
                    [
                        player => [Mood.neutral, "Okay, I'll pay it."],
                        guard => [Mood.happy, 'A wise choice, little thing.'],
                        execute(() => (pays = true)),
                    ],
                    "Forget it, I'm not paying.",
                    [
                        player => [Mood.sad, "Forget it, I'm not paying."],
                        guard => [Mood.angry, "In that case you're not crossing."],
                        execute(() => player.sendMessage('The guard blocks your path.')),
                    ],
                ],
            ],
        );
        if (!pays) {
            return;
        }
        if (coinsHeld(player) < TOLL) {
            await dialogue(
                [player, { npc: guard, key: 'guard' }],
                [guard => [Mood.angry, 'And where is your money? Grrrr!\nDo you want to get hurt or something?']],
            );
            return;
        }
        payCoins(player, TOLL);
    }
    player.sendMessage('You daringly jump across the chasm.');
    player.skills.addExp('agility', JUMP.xp);
    player.teleport(NORTH_SIDE.copy());
    await dialogue([player], [player => [Mood.happy, 'Phew! I just made it.']]);
};
const jumpBack = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.teleport(SOUTH_SIDE.copy());
    await dialogue([player], [player => [Mood.happy, "I'm glad that was easier on the way back!"]]);
};

/** The broken bridge to Toban's island, which nobody crosses. */
const TOBANS_BRIDGE = 2834;
const bridgeIsOut = ({ player }: ObjectInteractionAction): unknown =>
    dialogue(
        [player],
        [
            player => [
                Mood.confused,
                "What's this? The bridge is out - I'll need to find another way in. I can see a ladder up there coming out of a hole; there must be a tunnel that leads here...",
            ],
        ],
    );

const hook = (ids: number[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}`),
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:gu_tanoth',
    hooks: [
        hook(
            GATES.flatMap(({ left, right }) => [left, right]),
            'open',
            cityGate,
        ),
        hook([BATTLEMENT], 'climb-over', climbBattlement),
        hook([JUMP.out], 'jump-from', jumpOut),
        hook([JUMP.back], 'jump-from', jumpBack),
        hook([TOBANS_BRIDGE], 'climb-over', bridgeIsOut),
    ],
};
