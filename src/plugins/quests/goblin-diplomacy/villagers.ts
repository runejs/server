import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { type Colour, colourOf, rivalOf } from './quarrel';

/**
 * The armed goblins of the village, who each swear by their general's colour. The words are the OSRS wiki's transcript;
 * it has only the red ones' reason, so the green ones' is Lost City 377's (goblin_armed_green.rs2), as are the moods.
 */
const REASONS: Record<Colour, string> = {
    red: `Cos General Bentnoze says so, and he bigger than me.`,
    green: `I forgot now, but General Wartface says it is. So it must be.`,
};

/** Which general each colour obeys. */
const GENERAL: Record<Colour, string> = { red: 'General Bentnoze', green: 'General Wartface' };

/** Asked of one that is quarrelling, who answers and is answered back (the OSRS wiki's transcript, its third dialogue). */
// UNVERIFIED (CQ-44): that it was there in 2006, and the faces; Lost City 377 has no such talk. A film of it would settle both.
const askWhy = (player: Player, goblin: Npc, rival: Npc): Promise<boolean> => {
    const [mine, theirs] = [colourOf(goblin), colourOf(rival)];
    return dialogue(
        [player, { npc: goblin, key: 'goblin' }, { npc: rival, key: 'rival' }],
        [
            player => [Mood.quiz, `Why are you fighting?`],
            goblin => [Mood.goblinchat, `He wearing ${theirs} armour! ${GENERAL[mine]} tell us wear ${mine}!`],
            rival => [Mood.goblinchat, `But ${GENERAL[theirs]} say we must wear ${theirs}!`],
        ],
    );
};

export const talkToArmedGoblin: npcInteractionActionHandler = async ({ player, npc }) => {
    const rival = rivalOf(npc);
    if (rival) {
        await askWhy(player, npc, rival);
        return;
    }
    const colour = colourOf(npc);
    await dialogue(
        [player, { npc, key: 'goblin' }],
        [
            goblin => [Mood.goblinchat, colour === 'red' ? `Red armour best!` : `Green armour best.`],
            // UNVERIFIED (ST-12): the words and order of OSRS's transcript; Lost City 377 has "Err ok." first, then the question, and nothing dated speaks
            // for either. A film of the choices would settle it.
            options => [
                `Why is ${colour} best?`,
                [player => [Mood.confused, `Why is ${colour} best?`], goblin => [Mood.goblinchat, REASONS[colour]]],
                `Err, okay.`,
                [player => [Mood.confused, `Err, okay.`]],
            ],
        ],
    );
};
