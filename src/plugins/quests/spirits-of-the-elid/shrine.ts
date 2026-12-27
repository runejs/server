import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { openBook } from '@plugins/items/books/book-reader';
import { BALLAD, QUEST_ID, SOLE, STATUETTE, Stage, isDone, stageOf } from './stages';

/** The statuette on its plinth, and it is over in the same tick: statuette, ballad and what is left of the soles are gone (OSRS 1788, t5539). */
export const statuetteOnPlinth = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (isDone(player) || stageOf(player) < Stage.hasStatuette || player.removeFirstItem(STATUETTE) === -1) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    for (const key of [BALLAD, SOLE]) {
        while (player.removeFirstItem(key) !== -1) {
            // Every one of them
        }
    }
    player.setQuestProgress(QUEST_ID, 'complete');
};

/** The Ballad of Jareesh, as the OSRS wiki has it (17 July 2019) and the RuneScape wiki had it on 4 December 2007. */
export const BALLAD_OF_JAREESH = [
    ['Clad all in the robes for She', 'we travelled north expediently.'],
    ['Go beseech the guardians we were sent,', "so to the river's source we went."],
    ['Through the cave we had to travel.', 'There was mystery to unravel.'],
    ['We came upon a great stone door', 'but our priestess knew the score.'],
    ['She used the great ancestral key.', 'We passed through very easily.'],
    ['Three great men all hewn of rock,', 'three small chambers they did block.'],
    ['The first all made of rock quite black,', 'our fighting men went to attack.'],
    ['They went with arrow, blade and spell,', 'but the man they could not fell'],
    ['Many men did fall that day,', 'while others turned and ran away'],
    ['I had little hope at all,', 'as I watched my kinsmen fall.'],
    ['My warhammer I boldy heft', 'and struck a blow which while was deft,'],
    ['should give scant harm to one so strong', 'or so I thought, nay I was wrong.'],
    ['The rockman fell down with a crash,', 'which sent up clouds of dust and ash.'],
    ['Just myself left and alas,', 'two more rockmen left to pass.'],
    ['Still buoyed on by my first success', 'onwards bravely I did press.'],
    ['Next man was of rock hued grey', 'and this one next I planned to slay'],
    ['Crushing blows I rained on him,', 'but things were looking very grim'],
    ['Not a scratch could I make', 'Anon my limbs began to ache.'],
    ['The rockman gave a mighty roar', 'so fierce I made fast for the door.'],
    ['How to beat that second man', 'to this day I have no plan.'],
    ['My hammer never left a dent.', 'I never reached whence I was sent.'],
];

/** UNVERIFIED (SE-G): in which of the cache's windows one reads it, which nobody recorded: ours is the book, a verse of two lines and an empty one after it. */
const VERSES_A_PAGE = 5;
export const readsBallad: itemInteractionActionHandler = ({ player }) => {
    const pages = Array.from({ length: Math.ceil(BALLAD_OF_JAREESH.length / VERSES_A_PAGE) }, (_, page) =>
        BALLAD_OF_JAREESH.slice(page * VERSES_A_PAGE, (page + 1) * VERSES_A_PAGE)
            .map(verse => verse.join('\n'))
            .join('\n\n'),
    );
    openBook(player, 'The Ballad of Jareesh', pages);
};
