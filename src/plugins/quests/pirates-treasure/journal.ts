import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { CHEST_KEY, CrateRum, Employer, type HuntState, KARAMJAN_RUM, PIRATE_MESSAGE, Stage, stateOf } from './stages';

/**
 * As videos show it, line for line: SInMQzx1K1I (15 May 2007, 0:18) the first page; ySRMuGXaxr0 (26 August 2008) and
 * q91P1HLRoe0 (23 October 2008) the rum sought, hidden and shipped, and the key held. The rest is Lost City 377's
 * hunt_journal.rs2, which its authors took from OSRS and those videos. Every paragraph is followed by an empty line.
 */

/** Paragraphs with an empty line between each. */
const paragraphs = (...texts: string[]): string => journal(texts.join('\n\n'));

const metFrank = `I have spoken to ${red('Redbeard Frank')}. He has agreed to tell me\nthe location of some ${red('treasure')} for some ${red('Karamja Rum')}.`;
const metFrankDone = done(`I have spoken to Redbeard Frank. He has agreed to tell me\nthe location of some treasure for some Karamja Rum.`);

const tookPlantationJobDone = done(
    `I have taken employment on the banana plantation, as the\nCustoms Officers might not notice the rum if it is covered\nin bananas.`,
);
const hidRumDone = done(`I have hidden my rum in the crate. I should fill it with\nbananas and speak to Luthas to have it shipped over.`);
const shippedDone = done(
    `I have spoken to Luthas, and the crate has been shipped\nto Wydin's store in Port Sarim. Now all I have to do is get to\nit...`,
);
const shipped = `I have spoken to ${red('Luthas')}, and the crate has been shipped\nto ${red("Wydin's store")} in ${red('Port Sarim')}. Now all I have to do is get to\nit...`;
const tookStoreJob = `I have taken a job at ${red("Wydin's store.")} I now have access to\nthe back room of his shop where the ${red('rum')} is hidden.`;
const haveRum = `I have the ${red('Karamja Rum')}. I should take it to ${red('Redbeard Frank')}.`;
const lostRum = `I had some ${red('rum')}, but I seem to have lost it. I will need to\nsmuggle some more off ${red('Karamja')}.`;

const smuggledDone = done(`I have smuggled some rum off Karamja, and retrieved it\nfrom the back room of Wydin's shop.`);
const gaveRumDone = done(
    `I have given the rum to Redbeard Frank. He has told me\nthat the treasure is hidden in the chest in the upstairs\nroom of the Blue Moon Inn in Varrock.`,
);
const openedChestDone = done(`I have opened the chest in the Blue Moon, and found a\nnote inside. I think it will tell me where to dig.`);
const noteReadsDone = done(
    `The note reads 'Visit the city of the White Knights. In the\npark, Saradomin points to the X which marks the spot.'`,
);

/** The fetching of the rum, by where the rum is and whom the player works for. */
export const fetchRumJournal = (state: Pick<HuntState, 'employed' | 'crateBananas' | 'crateRum'>, holdsRum: boolean): string => {
    const lines = [metFrank];
    const plantation = (state.employed & Employer.plantation) !== 0;
    const store = (state.employed & Employer.foodStore) !== 0;
    if (!store) {
        if (state.crateRum === CrateRum.shipped) {
            lines.push(tookPlantationJobDone, hidRumDone, shipped);
        } else if (!plantation) {
            lines.push(
                holdsRum
                    ? `I have the ${red('rum')}, and now I need to find a way to get the rum\noff ${red('Karamja')}. This might be tricky, as the ${red('Customs Officers')}\nare searching people for it.`
                    : `I need to go to ${red('Karamja')} and buy some ${red('rum')}. I hope it is not\ntoo expensive.`,
            );
        } else {
            lines.push(
                `I have taken employment on the ${red('banana plantation')}, as the\n${red('Customs Officers')} might not notice the ${red('rum')} if it is covered\nin ${red('bananas')}.`,
            );
            if (holdsRum && state.crateRum === CrateRum.none) {
                lines.push(`I'm sure I will be able to hide my ${red('rum')} in the next crate\ndestined for ${red("Wydin's store.")}`);
            } else if (state.crateRum === CrateRum.inCrate) {
                lines.push(
                    state.crateBananas < 10
                        ? `I have hidden my ${red('rum')} in the crate. I should fill it with\n${red('bananas')} and speak to ${red('Luthas')} and have it shipped over.`
                        : `I have hidden my ${red('rum')} in the crate and filled it with\n${red('bananas')}. I should speak to ${red('Luthas')} and have it shipped\nover.`,
                );
            } else {
                lines.push(`Now all I need is some ${red('rum')} to hide in the next crate\ndestined for ${red("Wydin's store.")}`);
            }
        }
    } else if (!plantation && state.crateRum === CrateRum.shipped) {
        lines.push(tookPlantationJobDone, hidRumDone, shippedDone, tookStoreJob);
    } else if (state.crateRum === CrateRum.none) {
        lines.push(holdsRum ? haveRum : lostRum);
    } else if (plantation) {
        // Working for both again, smuggling more after losing the first bottle (377: "Matches OSRS re-smuggling")
        lines.push(tookStoreJob);
    }
    return paragraphs(...lines);
};

/** Frank's key in hand, the note found, or the key lost. */
export const keyJournal = (holdsMessage: boolean, holdsKey: boolean): string =>
    paragraphs(
        metFrankDone,
        smuggledDone,
        `I have given the rum to ${red('Redbeard Frank')}. He has told me\nthat the ${red('treasure')} is hidden in the chest in the upstairs\nroom of the ${red('Blue Moon Inn')} in ${red('Varrock')}.`,
        holdsMessage
            ? `I have opened the chest in the ${red('Blue Moon')}, and found a\n${red('note')} inside. I think it will tell me where to dig.`
            : holdsKey
              ? `I have a ${red('key')} that can be used to unlock the chest that\nholds the treasure.`
              : `I have lost the ${red('key')} that ${red('Redbeard Frank')} gave me. I should\nsee if he has another.`,
    );

export const PIRATES_TREASURE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: paragraphs(
        `I can start this quest by speaking to ${red('Redbeard Frank')} who\nis at ${red('Port Sarim')}.`,
        `There aren't any requirements for this quest.`,
    ),
    [Stage.fetchRum]: (player: Player) => fetchRumJournal(stateOf(player), player.inventory.has(KARAMJAN_RUM)),
    [Stage.receivedKey]: (player: Player) => keyJournal(player.inventory.has(PIRATE_MESSAGE), player.inventory.has(CHEST_KEY)),
    [Stage.readNote]: paragraphs(
        metFrankDone,
        smuggledDone,
        gaveRumDone,
        openedChestDone,
        `The note reads ${red(`'Visit the city of the White Knights. In the\npark, Saradomin points to the X which marks the spot.'`)}`,
    ),
    complete: paragraphs(metFrankDone, smuggledDone, gaveRumDone, openedChestDone, noteReadsDone, QUEST_COMPLETE),
};
