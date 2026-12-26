import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { voidKnightsSquireTalk } from '@plugins/npcs/void-knights/talk';
import { Mood } from '@plugins/quests/mesanim';
import { COMBAT_LEVEL, MOST_PLAYERS, enoughAboard, fewestPlayers } from './lander';

/** The squire before the lander, who calls for players and explains it. */
export const RECRUITER = 'rs:squire:3802';

/** Recorded (OSRS): the one call every 75 ticks while there are too few, the other every ten once there are enough. */
const TOO_FEW = { every: 75, line: 'Come on, we need more recruits!' };
const ENOUGH = { every: 10, line: "We're about to launch!" };

/** UNVERIFIED (PC-3): that they called so in 2006. A film beside the lander would settle it. */
export const recruit: npcInitActionHandler = async ({ npc }) => {
    try {
        while (npc.exists) {
            await npc.tickQueue.requestTicks({ ticks: 1, pausable: true });
            const { every, line } = enoughAboard() ? ENOUGH : TOO_FEW;
            if (activeWorld.currentTick % every === 0) {
                npc.say(line);
            }
        }
    } catch {
        // Gone from the world
    }
};

/**
 * The OSRS wiki's Transcript:Squire (Novice), without its three landers: in 2006 there was the one.
 *
 * UNVERIFIED (PC-3): the words, today's but for that. A film of 2006 of the talk would settle them.
 */
export const explain: npcInteractionActionHandler = ({ player, npc }) =>
    dialogue(
        [player, { npc, key: 'knight' }],
        voidKnightsSquireTalk({
            [`What's going on here?`]: [
                player => [Mood.neutral, `What's going on here?`],
                knight => [Mood.neutral, `This is where we launch our landers to combat the invasion of the nearby islands.`],
                player => [Mood.neutral, `So how do they work?`],
                knight => [
                    Mood.neutral,
                    `Simple. We send a lander out every few minutes, however we need at least ${fewestPlayers()} volunteers or it's a suicide mission. The lander can only hold a maximum of ${MOST_PLAYERS} people though, so we do send them out early if they get full.`,
                ],
                knight => [
                    Mood.neutral,
                    `If you'd be willing to help us then just wait in the lander and we'll launch it as soon as it's ready. However you will need a combat level of ${COMBAT_LEVEL} to use this lander.`,
                ],
            ],
        }),
    );
