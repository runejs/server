import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { npcNear } from '@plugins/quests/shield-of-arrav/stages';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The ways about Gu'Tanoth, the ogres' city, that ask for no quest, as Lost City 377 has them (quest_itwatchtower.rs2): the jump across the chasm behind the low wall,
 * and the broken bridge. The gates, the wall and who keeps them are Watch Tower's.
 *
 * UNVERIFIED (RT-1): how the guard asks for the toll: both games' transcripts, so of August 2007 or before; 377 has "you can pay me first".
 */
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
        hook([JUMP.out], 'jump-from', jumpOut),
        hook([JUMP.back], 'jump-from', jumpBack),
        hook([TOBANS_BRIDGE], 'climb-over', bridgeIsOut),
    ],
};
