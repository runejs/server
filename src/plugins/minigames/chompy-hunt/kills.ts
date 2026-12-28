import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { dropFor } from '@plugins/combat/core/drop-for';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Stage, goesFrom, isDone, stateOf, update } from '@plugins/quests/big-chompy-bird-hunting/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { DEAD_BIRD } from './hunt';
import { HIGHEST, rankOf } from './ranks';

/** A bird shot: the notch it makes on the bow, what the bow tells of them, and the plucking. Lost City 377's chompy_bird.rs2 and ogre_bow.rs2. */

const MOST = 100_000;
const REWARD_AT_LAST = 30_000;
/** The bird as a thing in a box, chompy_bird_obj: nobody ever carries it. */
const PICTURE = 'rs:unnamed_2884';

const THE_HIGHEST = `This is the highest honour that can be bestowed on any`;

/** Every bird shot after the quest is a notch; the first shot in it is the quest's. */
const notches = (hunter: Player): void => {
    if (goesFrom(hunter, Stage.hasBow, Stage.hasShotOne)) {
        return;
    }
    const { kills = 0 } = stateOf(hunter);
    if (!isDone(hunter) || kills >= MOST) {
        return;
    }
    hunter.sendMessage('You scratch a notch on your bow for the chompy bird kill.');
    update(hunter, { kills: kills + 1 });
    if (kills + 1 === HIGHEST.kills) {
        hunter.skills.addExp('ranged', REWARD_AT_LAST);
        hunter.sendMessage(`You've been awarded ranged experience for your relentless pursuit of chompies!`);
        void dialogue(
            [hunter],
            [
                item => [
                    PICTURE,
                    `<col=0000ff>**** Congratulations! 4000 Chompies! ****\n<col=800000>~ You're an Expert Dragon Archer! ~\n${THE_HIGHEST} chompy bird hunter.`,
                ],
            ],
        );
    }
};

/** Left lying as it fell, for whoever will pluck it. */
const LIES_FOR = 100;
export const birdHasFallen: npcDeathActionHandler = async ({ npc, killer }) => {
    if (killer && isPlayer(killer)) {
        notches(killer);
    }
    const dead = await activeWorld.spawnNpc(DEAD_BIRD, npc.position.copy(), 'SOUTH', 0, npc.instance, { respawn: false });
    await schedule(LIES_FOR);
    if (dead.exists) {
        dead.despawn();
    }
};

const BENDS_DOWN = 827;
const FEATHERS = [10, 29] as const;
export const plucks = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    player.sendMessage('You start plucking the chompy bird.');
    player.playAnimation(BENDS_DOWN);
    if (!(await waitsThere(player, 1)) || !npc.exists) {
        return;
    }
    dropFor(npc, player, 'rs:raw_chompy');
    dropFor(npc, player, 'rs:bones');
    giveOrDrop(player, { itemId: gameId('rs:feather'), amount: randomBetween(...FEATHERS) });
    npc.despawn();
};

const withArticle = (rank: string): string => `${/^[AEIOU]/.test(rank) ? 'an' : 'a'} ${rank}`;

/** Either ogre bow's "Check kills". */
export const tellsOfKills = async ({ player }: ItemInteractionAction): Promise<void> => {
    if (!isDone(player)) {
        player.sendMessage(`You've scratched up no kills yet!`);
        player.sendMessage(`You've got to complete the quest first!`);
        return;
    }
    const { kills = 0 } = stateOf(player);
    const rank = kills ? `~ You're ${withArticle(rankOf(kills))}! ~` : `You've not even started.`;
    player.sendMessage(`You've scratched up a total of ${kills} chompy bird kills so far!`);
    player.sendMessage(rank);
    const told =
        kills >= HIGHEST.kills
            ? `<col=0000ff>**** Congratulations! ****\n<col=800000>~ You're an Expert Dragon Archer! ~\n${THE_HIGHEST}\nchompy bird hunter.`
            : `You've killed a total of <col=0000ff>${kills}</col> chompy birds so far!\n\n<col=0000ff>${rank}`;
    await dialogue([player], [item => [PICTURE, told]]);
};
