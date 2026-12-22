import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { retreat } from '@plugins/combat/core/retreat';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Hans, the Duke's servant in the courtyard of Lumbridge Castle. The RuneScape Wiki of 13 Nov 2006 (revision 36976) has
 * his greeting and his three choices word for word, and that he "backs away" with "Help! Help!" over his head; the
 * answers and moods are Lost City 377's hans.rs2 (289's), which the OSRS wiki's Transcript:Hans (first revision,
 * 3758274) shares. Not here: how long the player has been here (OSRS, 13 Nov 2014), OSRS's undated "Nothing." and its
 * longer directions, and his treasure trail lines.
 */

/** How far from his spawn he runs (hans in Lost City's NPC config: maxrange=50). */
const MAX_RANGE = 50;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let threatened = false;
    await dialogue(
        [player, { npc, key: 'hans' }],
        [
            hans => [Mood.neutral, `Hello. What are you doing here?`],
            options => [
                `I'm looking for whoever is in charge of this place.`,
                [
                    player => [Mood.neutral, `I'm looking for whoever is in charge of this place.`],
                    hans => [Mood.neutral, `Who, the Duke? He's in his study, on the first floor.`],
                ],
                `I have come to kill everyone in this castle!`,
                [player => [Mood.angry, `I have come to kill everyone in this castle!`], execute(() => (threatened = true))],
                `I don't know. I'm lost. Where am I?`,
                [player => [Mood.confused, `I don't know. I'm lost. Where am I?`], hans => [Mood.neutral, `You are in Lumbridge Castle.`]],
            ],
        ],
    );
    if (threatened) {
        // He backs away: his face stays on the player until he has got away
        npc.face(player, false, false, false);
        void retreat(npc, player, MAX_RANGE).then(() => npc.clearFaceActor());
        await player.delayManager.scriptDelay(0);
        npc.say('Help! Help!');
    }
};

export default {
    pluginId: 'rs:hans',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:hans', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
