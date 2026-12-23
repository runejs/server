import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { askForWisdom } from '@plugins/npcs/barbarian-village/oracle-wisdom';
import { Mood } from '@plugins/quests/mesanim';
import { Oracle, dragonquest, gettingMapParts, stateOf, updateState } from './stages';

/**
 * The Oracle on Ice Mountain, to one looking for the map to Crandor: the rhyme of the four things that open the door beneath
 * the mountain (Lost City 377's oracle.rs2). To anyone else she is herself (npcs/barbarian-village/oracle.plugin.ts).
 */

// UNVERIFIED (CQ-47): the rhyme's words, OSRS's by Lost City. A guide of November 2005 (nomadgaming.com) has "You must hold the
// following stuff." and "Finally, a bowl, that's not seen heat.". A film of 2005 to early 2007 would settle it.
const seekMapPiece = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I seek a piece of the map to the island of Crandor.`],
    execute(() => updateState(player, { oracle: Math.max(stateOf(player).oracle, Oracle.spokenToOracle) })),
    oracle => [
        Mood.neutral,
        `The map's behind a door below,\nbut entering is rather tough.\nThis is what you need to know:\nYou must use the following stuff.`,
    ],
    oracle => [
        Mood.neutral,
        `First, a drink used by a mage.\nNext, some worm string, changed to sheet.\nThen, a small crustacean cage.\nLast, a bowl that's not seen heat.`,
    ],
];

export const talkToOracle: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!gettingMapParts(dragonquest(player)) || stateOf(player).oracle < Oracle.knowsAboutOracle) {
        return PASS;
    }
    await dialogue(
        [player, { npc, key: 'oracle' }],
        [
            options => [
                `I seek a piece of the map to the island of Crandor.`,
                seekMapPiece(player),
                `Can you impart your wise knowledge to me, O Oracle?`,
                askForWisdom(),
            ],
        ],
    );
};
