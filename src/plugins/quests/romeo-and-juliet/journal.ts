import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { CADAVA_BERRIES, CADAVA_POTION, Stage, carries } from './stages';

/**
 * 2009scape's RomeoJuliet journal, whose breaks are those of three videos of 2008: QMFBcDCVpSY (15 June, 0:31),
 * rVoZHYV0Rws (25 August, 1:02) and EJKjhVoVsIY (23 October, 1:23), at Father Lawrence and the Apothecary. Its stage-20 line is a broken concatenation there ("She gave me a message + 7+ 7);
 * take back"); the stage-30 page's wording is used. The completed page shows the whole story where 2009scape shows
 * only its tail to fit the page: this journal scrolls.
 */
const agreed = done(`I have agreed to find Juliet for Romeo and tell her how he\nfeels. For some reason he can't just do this himself.`);
const foundJuliet = done(`I found Juliet on the Western edge of Varrock, and told\nher about Romeo. She gave me a message to take back.`);
const delivered = done(
    `I delivered the message to Romeo, and he was sad to hear\nthat Juliet's father opposed their marriage. However, he\nsaid that Father Lawrence might be able to overcome this.`,
);
const lawrence = done(
    `I found Father Lawrence and he suggested the use of a\npotion to fool Juliet's father that she is dead so that\nRomeo and Juliet can be together in peace.`,
);
const apothecary = done(`I went to the Apothecary regarding making this cadava\npotion, and he told me to bring him some cadava berries.`);
const toJuliet = done(`After the Apothecary made me the potion, I delivered it to\nJuliet. She asked me to tell Romeo the plan.`);

const berriesOrPotion = (player: Player): string => {
    if (carries(player, CADAVA_POTION)) {
        return `I should take this ${red('cadava potion')} to ${red('Juliet.')}`;
    }
    if (carries(player, CADAVA_BERRIES)) {
        return `I should take these ${red('cadava berries')} to the ${red('Apothecary.')}`;
    }
    return `I will have to find some ${red('Cadava berries')} somewhere!`;
};

export const ROMEO_AND_JULIET_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Romeo')} in ${red('Varrock')}\ncentral square by the ${red('fountain.')}`,
    ),
    [Stage.spokenRomeo]: journal(agreed, `I should go and speak to ${red('Juliet')}, wherever she is?`),
    [Stage.spokenJuliet]: journal(agreed, foundJuliet, `I should take the ${red('message')} from ${red('Juliet')} to ${red('Romeo.')}`),
    [Stage.passedMessage]: journal(agreed, foundJuliet, delivered, `I should find ${red('Father Lawrence')} and see how we can help`),
    [Stage.spokenFather]: journal(
        agreed,
        foundJuliet,
        delivered,
        lawrence,
        `I need to find the ${red('Apothecary')} to make a ${red('cadava potion.')}`,
    ),
    [Stage.spokenApothecary]: (player: Player) => journal(agreed, foundJuliet, delivered, lawrence, apothecary, berriesOrPotion(player)),
    [Stage.julietCrypt]: journal(
        agreed,
        foundJuliet,
        delivered,
        lawrence,
        apothecary,
        toJuliet,
        `I have to find ${red('Romeo')} and tell him what's happened.`,
    ),
    complete: journal(
        agreed,
        foundJuliet,
        delivered,
        lawrence,
        apothecary,
        toJuliet,
        done(
            `I told Romeo what was going to happen, but I'm not exactly\nsure he understood what was happening. Ah well, I was\nrewarded for all of my help regardless.`,
        ),
        QUEST_COMPLETE,
    ),
};
