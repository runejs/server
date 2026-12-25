import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Sir Vyvin, in his room on the castle's top floor: 2004scape's sir_vyvin.rs2, the same at every stage. Talking does
 * not move him from his cupboard; that is up to the player.
 */

/** Who is talking to him. */
const talkers = new WeakMap<Npc, Set<Player>>();

/** Whether somebody else has his ear. */
export const listensToAnother = (vyvin: Npc, player: Player): boolean => [...(talkers.get(vyvin) ?? [])].some(other => other !== player);

export const talkToSirVyvin: npcInteractionActionHandler = async ({ player, npc }) => {
    const talking = talkers.get(npc) ?? new Set<Player>();
    talkers.set(npc, talking.add(player));
    // One who leaves the world in the middle of it never closes the box
    const stopListening = player.onLogout(() => talking.delete(player));
    try {
        await dialogue(
            [player, { npc, key: 'vyvin' }],
            [
                player => [Mood.neutral, `Hello.`],
                vyvin => [Mood.neutral, `Greetings traveller.`],
                options => [
                    `Do you have anything to trade?`,
                    [player => [Mood.quiz, `Do you have anything to trade?`], vyvin => [Mood.neutral, `No, I'm sorry.`]],
                    `Why are there so many knights in this city?`,
                    [
                        player => [Mood.quiz, `Why are there so many knights in this city?`],
                        vyvin => [
                            Mood.neutral,
                            `We are the White Knights of Falador. We are the most powerful order of knights in the land. We are helping the king Vallance rule the kingdom as he is getting old and tired.`,
                        ],
                    ],
                    // UNVERIFIED (CW-115): "just", on film (B4LAIfKVFXc, 1 January 2008, 2:05); not in Lost City 377. A film of 2006 would settle it.
                    `Can I just distract you for a minute?`,
                    [
                        player => [
                            Mood.happy,
                            `Can I just talk to you very slowly for a few minutes, while I distract you, so that my friend over there can do something while you're busy being distracted by me?`,
                        ],
                        vyvin => [Mood.confused, `... ...what?`],
                        vyvin => [Mood.confused, `I'm... not sure what you're asking me... you want to join the White Knights?`],
                        player => [Mood.happy, `Nope. I'm just trying to distract you.`],
                        vyvin => [Mood.confused, `... ...you are very odd.`],
                        player => [Mood.happy, `So can I distract you some more?`],
                        vyvin => [Mood.confused, `... ...I don't think I want to talk to you anymore.`],
                        player => [Mood.happy, `Ok. My work here is done. 'Bye!`],
                    ],
                ],
            ],
        );
    } finally {
        stopListening();
        talking.delete(player);
    }
};
