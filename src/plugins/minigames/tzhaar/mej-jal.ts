import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * What TzHaar-Mej-Jal, the master of the Fight Cave, says into one's chatbox from outside it: recorded in OSRS with these faces, all
 * the same each time (nine runs). Jad's coming is on film as well (video ePGE0q1aREk, 21 November 2006, at 0:19), and so is the line
 * with the cape, whose end OSRS has another way (video Pyv0qOKNYQQ, 11 March 2007, at 6:32).
 */
const LINES = {
    onYourOwn: [Mood.angry, "You're on your own now JalYt, prepare to fight for your life!"],
    jadComes: [Mood.angry, 'Look out, here comes TzTok-Jad!'],
    youTried: [Mood.sad, 'Well I suppose you tried... better luck next time.'],
    wellDone: [Mood.neutral, 'Well done in the cave, here take TokKul as reward.'],
    impressed: [Mood.happy, 'You even defeated TzTok-Jad, I am most impressed! Please accept this gift as a reward.'],
} as const;

export const MEJ_JAL = 'rs:tzhaar_mej_jal';

export const jalSays = async (player: Player, line: keyof typeof LINES): Promise<void> => {
    const tree: DialogueTree = [(jal: Npc) => [...LINES[line]]];
    await dialogue([player, { npc: MEJ_JAL, key: 'jal' }], tree);
};
