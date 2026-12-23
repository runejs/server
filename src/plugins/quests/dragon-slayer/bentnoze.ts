import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { dragonquest, gettingMapParts, stateOf } from './stages';

/**
 * General Bentnoze's word on Wormbrain: Lost City 377's general_bentnoze.rs2 asks, before anything else, whether the
 * player wants to know of the goblin with the map piece, while the pieces are sought and Oziach has named the
 * goblins. Wartface has no such line. The other choice, "So how is life for the goblins?", goes on into the
 * generals' own talk, which is Goblin Diplomacy's.
 */

// UNVERIFIED (CQ-49): the talk, for which Lost City names no source but that it is Bentnoze's alone; nomadgaming.com (November
// 2005) has the choice word for word, but of either general. A film would settle it.
export const asksAfterWormbrain = (player: Player): boolean => gettingMapParts(dragonquest(player)) && stateOf(player).knowsAboutGoblin;

export const talkToBentnozeForDragonSlayer: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!asksAfterWormbrain(player)) {
        return PASS;
    }
    let lifeForGoblins = false;
    const finished = await dialogue(
        [player, { npc, key: 'bentnoze' }],
        [
            options => [
                `I've heard that one of your number has got hold of part of a map.`,
                [
                    player => [Mood.neutral, `I've heard that one of your number has got hold of part of a map.`],
                    bentnoze => [Mood.goblin, `Aha, that'd be Wormbrain.`],
                    player => [Mood.quiz, `Where would he be?`],
                    bentnoze => [Mood.goblin, `Wormbrain steals too much.\nHe got caught.\nNow he lives in Port Sarim town jail.`],
                ],
                `So how is life for the goblins?`,
                [player => [Mood.quiz, `So how is life for the goblins?`], execute(() => (lifeForGoblins = true))],
            ],
        ],
    );
    return finished && lifeForGoblins ? PASS : undefined;
};
