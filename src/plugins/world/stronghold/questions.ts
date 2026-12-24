import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import * as data from '../../../../data/config/stronghold/questions.json';

/** One answer to a door's question, and what the door says to it. */
export interface Choice {
    say: string;
    reply: string;
    /** Whether it lets the player through: the right one, those that are only "Quite good", and one wrong one. */
    passes?: boolean;
    /** Where the reply is from, if not from a film. */
    from?: string;
}

export interface Question {
    ask: string;
    choices: Choice[];
    from?: string;
}

export const QUESTIONS: readonly Question[] = data.questions;

/** The spirit in a door: the NPC whose head is shown, and the name over it. */
export interface Speaker {
    npc: string;
    name: string;
}

/** What a door says, page by page. Whether the player heard it out. */
export const doorSays = (player: Player, { npc, name }: Speaker, lines: string[]): Promise<boolean> =>
    dialogue(
        [player, { npc, key: 'door', name }],
        lines.map(line => door => [Emote.TALKING_DOOR, line]),
    );

/**
 * Asks until an answer lets the player through: a wrong one is followed by another question at once (IMb-MoHY-lE, 5 November
 * 2006, 8:32). False when the player leaves off.
 */
export const answersTheDoor = async (player: Player, { npc, name }: Speaker): Promise<boolean> => {
    for (;;) {
        const { ask, choices } = QUESTIONS[randomBetween(0, QUESTIONS.length - 1)];
        let passes = false;
        const tree: DialogueTree = [
            door => [Emote.TALKING_DOOR, `To pass you must answer me this: ${ask}`],
            options =>
                choices.flatMap(choice => [
                    choice.say,
                    [
                        door => [Emote.TALKING_DOOR, choice.reply],
                        execute(() => {
                            passes = choice.passes === true;
                        }),
                    ],
                ]),
        ];
        if (!(await dialogue([player, { npc, key: 'door', name }], tree))) {
            return false;
        }
        if (passes) {
            return true;
        }
    }
};
