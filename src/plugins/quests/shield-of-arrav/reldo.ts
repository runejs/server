import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { talkToReldo } from '@plugins/quests/the-knights-sword/reldo';
import { Phoenix, gangsOf, isComplete, setPhoenix } from './stages';

/**
 * Reldo's part in the quest, 377's reldo.rs2: he points a player without a quest to the book, and once it is read
 * sends them to Baraek. His menu itself is The Knight's Sword's (talkToReldo), which takes this quest's choice from
 * `arravReldoBranches` (reldo-branch.ts).
 */

const readBook = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Ok. I've read the book. Do you know where I can find the Phoenix Gang?`],
    reldo => [Mood.neutral, `No, I don't. I think I know someone who might however.`],
    execute(() => setPhoenix(player, Phoenix.spokenReldo)),
    reldo => [
        Mood.neutral,
        `If I were you I would talk to Baraek, the fur trader in the market place. I've heard he has connections with the Phoenix Gang.`,
    ],
    player => [Mood.happy, `Thanks, I'll try that!`],
];

/**
 * Ahead of The Knight's Sword's hooks for him: with the book read he talks of it in place of his menu; while the quest
 * is under way he answers with his menu ahead of any dynamic quest; otherwise the hooks behind answer.
 */
export const talkToReldoForArrav: npcInteractionActionHandler = async action => {
    const { player, npc } = action;
    const { phoenix, blackArm } = gangsOf(player);
    if (phoenix === Phoenix.readBook) {
        const shown = player.getMorphedNpcDetails(npc)?.gameId ?? npc.id;
        await dialogue([player, { npc: shown, key: 'reldo' }], readBook(player));
        return;
    }
    if ((phoenix > 0 || blackArm > 0) && !isComplete(player)) {
        return talkToReldo(action);
    }
    return PASS;
};
