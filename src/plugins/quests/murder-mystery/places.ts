import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Poison, type Suspect, isMurderer, learnsOfPoison, poisonOf } from './case';
import { ifAsked } from './evidence';

/**
 * The six things the Sinclairs say they bought poison for. Five were poisoned; the murderer's was not, and that is the proof of the lie. Before the murderer
 * has told it, each has but a plain line.
 *
 * UNVERIFIED (MT-89): that it is the murderer's own answer that does it, for all six: Lost City sets it so, with a note that it is to be found out.
 */
interface Place {
    of: Suspect;
    plain: string;
    poisoned: string;
    /** What shows that nobody used poison there. */
    untouched: (learns: DialogueTree[number]) => DialogueTree;
}
const seen =
    (line: string) =>
    (learns: DialogueTree[number]): DialogueTree => [learns, text => line];

const PLACES: Record<number, Place> = {
    2650: {
        of: 'anna',
        plain: `It's a heap of compost.`,
        poisoned: 'There is a faint smell of poison behind the smell of the compost.',
        untouched: seen(
            `The compost is teeming with maggots.\nSomebody should really do something about it.\nIt's certainly clear nobody's used poison here.`,
        ),
    },
    2651: {
        of: 'bob',
        plain: `It's a very old beehive.`,
        poisoned: 'The hive is empty. There are a few dead bees\nand a faint smell of poison.',
        untouched: seen(`The beehive buzzes with activity.\nThese bees definitely don't seem poisoned at all.`),
    },
    2652: {
        of: 'carol',
        plain: `It's the drains from the kitchen.`,
        poisoned: 'The drain seems to have been recently cleaned.\nYou can still smell the faint aroma of poison.',
        untouched: seen(
            `The drain is totally blocked.\nIt really stinks. No, it REALLY smells bad.\nIt's certainly clear nobody's cleaned it recently.`,
        ),
    },
    2653: {
        of: 'david',
        plain: `It looks like a spiders' nest of some kind...`,
        poisoned: 'A faint smell of poison and a few dead spiders\nis all that remains of the spiders nest.',
        untouched: seen(
            `There is a spiders' nest here. You estimate there must be at least a few hundred spiders ready to hatch. It's certainly clear nobody's used poison here.`,
        ),
    },
    2654: {
        of: 'elizabeth',
        plain: 'A fountain with large numbers of insects around the base.',
        poisoned:
            'There are a lot of dead mosquitos around\nthe base of the fountain. A faint smell of\npoison is in the air, but the water seems clean.',
        untouched: learns => [
            text => `The fountain is swarming with mosquitos.\nThere's a nest of them underneath the fountain.`,
            player => [Mood.angry, `I hate mosquitos, they're so annoying!`],
            learns,
            text => `It's certainly clear nobody's used poison here.`,
        ],
    },
    2655: {
        of: 'frank',
        plain: 'The Sinclair Family Crest is hung up here.',
        poisoned: `The Sinclair family crest.\nIt's shiny and freshly polished\nand has a slight smell of poison.`,
        untouched: seen(
            `It looks like the Sinclair family crest\nbut it is very dirty.\nYou can barely make it out under all of the grime.\nIt's certainly clear nobody's cleaned it recently.`,
        ),
    },
};
export const PLACE_IDS = Object.keys(PLACES).map(Number);

const shownThere = (player: Player, { of, poisoned, untouched }: Place): DialogueTree =>
    isMurderer(player, of) ? untouched(execute(() => learnsOfPoison(player, Poison.disproved))) : [text => poisoned];

export const looksAtPlace = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const place = PLACES[object.objectId];
    if (!place || !ifAsked(player)) {
        return;
    }
    if (poisonOf(player) < Poison.liedAbout) {
        player.sendMessage(place.plain);
        return;
    }
    await dialogue([player], shownThere(player, place));
};
