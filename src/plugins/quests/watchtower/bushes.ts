import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { Emote } from '@engine/world/actor/dialogue';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';
import { ARMOUR, DAGGER, EYE_PATCH, NAILS, ROBE, gives, holds } from './things';

/** The bushes about the tower: five of them hold what a thief may have lost, and the nails alone are his. quest_itwatchtower.rs2. */
export const BARE_BUSH = 2798;
interface Find {
    key: string;
    mood: Emote;
    says: string;
}
const FINDS: Record<number, Find> = {
    2799: {
        key: NAILS,
        mood: Mood.quiz,
        says: `What's this?\nDisgusting! Some fingernails.\nThey may be a clue though... I'd better take them.`,
    },
    2800: { key: DAGGER, mood: Mood.happy, says: `Aha a dagger!\nI wonder if this is evidence...` },
    2801: { key: EYE_PATCH, mood: Mood.happy, says: `I've found an eye patch; I had better show this to the Watchtower Wizard.` },
    2802: { key: ROBE, mood: Mood.happy, says: `Aha! A robe.\nThis could be a clue...` },
    2803: { key: ARMOUR, mood: Mood.happy, says: `Here's some armour; it could be evidence...` },
};
export const BUSHES = [BARE_BUSH, ...Object.keys(FINDS).map(Number)];

const thinks = (player: Player, mood: Emote, line: string): Promise<boolean> => dialogue([player], [player => [mood, line]]);
const WHY = `I am not sure why I am searching this bush.`;
const SEARCHED = `I have already searched this place.`;

export const searchesBush = async ({ player, object: { objectId } }: ObjectInteractionAction): Promise<void> => {
    const find = FINDS[objectId];
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        if (find?.key === NAILS) {
            player.forceChat(WHY);
        } else {
            await thinks(player, find ? Mood.confused : Mood.happy, WHY);
        }
        return;
    }
    if (!find || (stage > Stage.started && find.key !== NAILS)) {
        await thinks(player, Mood.happy, 'Hmmm, nothing here.');
        return;
    }
    if (stage > Stage.started || holds(player, find.key)) {
        await thinks(player, stage > Stage.started ? Mood.happy : Mood.quiz, SEARCHED);
        return;
    }
    gives(player, find.key);
    await thinks(player, find.mood, find.says);
};
