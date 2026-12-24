import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { type Act, type Visit, vanish, visitorTicks } from './visitors';

/** What the visitors who mean well have in common: how they speak, wave goodbye, and give up (Lost City 377's scripts). */

export const Gesture = { think: 857, bow: 858, angry: 859, cry: 860, wave: 863 } as const;

/** The client cycles before a visitor's gesture begins. */
const GESTURE_DELAY = 20;

export const gesture = (npc: Npc, animation: number): void => npc.playAnimation({ id: animation, delay: GESTURE_DELAY });

/** A line over the visitor's head, with a gesture when there is one. */
export const calls =
    (words: (player: Player) => string, animation?: number): Act =>
    ({ npc, player }) => {
        if (animation !== undefined) {
            gesture(npc, animation);
        }
        npc.say(words(player));
    };

/** A line in the chatbox, to whoever talks to the visitor. */
export const tells = async (player: Player, npc: Npc, mood: (typeof Mood)[keyof typeof Mood], words: string): Promise<void> => {
    await dialogue([player, { npc, key: 'visitor' }], [visitor => [mood, words]]);
};

/** `master` or `mistress`, `he` or `she`. */
export const isWoman = (player: Player): boolean => player.appearance.gender !== 0;
export const masterOrMistress = (player: Player): string => (isWoman(player) ? 'mistress' : 'master');
export const heOrShe = (player: Player): string => (isWoman(player) ? 'she' : 'he');

/** To anyone it has not come for, whose player has perhaps gone. */
export const tellsOfAnother = (player: Player, npc: Npc, whose: Player | undefined, however: 'However' | 'However,'): Promise<void> =>
    tells(
        player,
        npc,
        Mood.sad,
        whose
            ? `Sorry, but I'm trying to talk to ${whose.displayName}. ${however} ${heOrShe(whose)} appears to be ignoring me...`
            : "Sorry, but I'm trying to talk to another player. However, they appear to be ignoring me...",
    );

/** Its gift given, it waves, and is gone in a puff of smoke. */
export const takesItsLeave = async (visit: Visit): Promise<void> => {
    await visitorTicks(visit.npc, 2);
    gesture(visit.npc, Gesture.wave);
    await visitorTicks(visit.npc, 3);
    vanish(visit);
};

/** Its gift given, it is gone in a puff of smoke, without a word. */
export const vanishesSoon = async (visit: Visit): Promise<void> => {
    await visitorTicks(visit.npc, 4);
    vanish(visit);
};

/** Its player gone, it weeps, and is gone too. */
export const losesAFriend = async (visit: Visit): Promise<void> => {
    gesture(visit.npc, Gesture.cry);
    visit.npc.say('I lose more friends that way.');
    await visitorTicks(visit.npc, 3);
    vanish(visit);
};
