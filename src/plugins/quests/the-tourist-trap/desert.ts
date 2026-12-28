import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { pick } from '@plugins/npcs/by-itself';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';

/** What Ana has left behind on her way, and the camel before the wagon: the remake's, by Old School's transcript. */
export const FOOTPRINTS = [...Array.from({ length: 10 }, (_, i) => 18877 + i), 18898, 18899, 18900];
export const SCARF = 18875;
export const CAMEL = 18960;

const isLooking = (player: Player): boolean => stageOf(player) >= Stage.started;
const follows =
    (line: string) =>
    async ({ player }: ObjectInteractionAction): Promise<void> => {
        if (isLooking(player)) {
            await dialogue([player], [text => line]);
        } else {
            player.sendMessage('You see some footsteps in the sand.');
        }
    };
export const looksAtFootprints = follows(`This looks like some disturbed sand. Footsteps seem to be heading off towards the South.`);
export const searchesFootprints = follows(
    `You search the footsteps more closely. You can see that there are five sets of footprints. One set of footprints seems lighter than the others. The four other footsteps were made by heavier people with boots.`,
);

const SCARF_MOVES = 5055;
/** UNVERIFIED (MF-201 r): what the cactus says to who is not looking for her; the transcript has the one line. */
export const inspectsCactus = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.instance.animateGameObject(object, SCARF_MOVES);
    if (isLooking(player)) {
        await dialogue(
            [player],
            [text => `You remember that Irena mentioned something about Ana wearing a red scarf before she left for the desert.`],
        );
    }
};

const OF_CAMEL = [
    `I wonder if I can catch something from that camel?`,
    `That camel looks vicious, it'll probably eat me if I go too near!`,
    `Mmm... looks like that camel would make a nice kebab.`,
];
export const talksToCamel = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [player => [Mood.neutral, pick(OF_CAMEL)]]);
};
