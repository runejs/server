import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { PRYSIN_KEY, QUEST_ID, ROVIN_KEY, Stage, TRAIBORN_KEY, bonesStillNeeded, carries, owns } from './stages';

/**
 * 2009scape's DemonSlayer journal (the 2009 game's), with Lost City 377's demon_journal.rs2 where 2009scape's is
 * broken: its "3rd Key" line drawn over another and its Traiborn always needing 25 bones. The keys are numbered as
 * 2009scape has them: the drain's first, Rovin's second, Traiborn's third. The lines' breaks and the empty lines are as on
 * two old screenshots of the first and the last page (Indio3's quest-journals, quest_demon); the first page has no level for the demon, nor
 * has Lost City 377.
 */
const fortune = done(
    `I spoke to the Gypsy in Varrock Square who saw my future.\nUnfortunately it involved killing a demon who nearly\ndestroyed Varrock over 150 years ago.`,
);
const needSilverlight = `To defeat the ${red('demon')} I need the magical sword ${red('Silverlight.')}`;
const reclaimed = done(`I reclaimed the magical sword Silverlight from Sir Prysin.`);

/** What the key hunt's journal says, from the keys carried (inventory) or kept (banked too) and Traiborn's bones. */
export interface KeyHunt {
    carried: { drain: boolean; rovin: boolean; traiborn: boolean };
    owned: { drain: boolean; rovin: boolean; traiborn: boolean };
    /** Bones Traiborn still wants, once he has asked for them; null before. */
    bonesNeeded: number | null;
}

export const keyHuntJournal = ({ carried, owned, bonesNeeded }: KeyHunt): string => {
    if (carried.drain && carried.rovin && carried.traiborn) {
        return journal(
            fortune,
            needSilverlight,
            `Now I have ${red('all 3 keys')} I should go and speak to ${red('Sir Prysin')}\nand collect the magical sword ${red('Silverlight')} from him.`,
        );
    }
    const traibornLines =
        bonesNeeded === null
            ? [`The ${red('3rd Key')} is with the Wizard Traiborn at the Wizards'\nTower.`]
            : [
                  `The ${red('3rd Key')} is with Wizard Traiborn at the Wizards' Tower.`,
                  `${red('Traiborn')} needs ${red(String(bonesNeeded))} more ${red('bones.')}`,
              ];
    return journal(
        fortune,
        needSilverlight,
        `${red('Sir Prysin')} needs ${red('3 keys')} before he can give me ${red('Silverlight.')}`,
        owned.drain ? done(`I have the 1st Key with me.`) : `The ${red('1st Key')} was dropped down the palace kitchen drains.`,
        owned.rovin ? done(`I have the 2nd Key with me.`) : `The ${red('2nd Key')} is with Captain Rovin in Varrock Palace.`,
        ...(owned.traiborn ? [done(`I have the 3rd Key with me.`)] : traibornLines),
    );
};

const keyHuntOf = (player: Player): string => {
    const stage = player.getQuest(QUEST_ID).progress;
    const bonesBegun = typeof stage === 'number' && stage >= Stage.findBones && stage < Stage.gotTraibornKey;
    return keyHuntJournal({
        carried: { drain: carries(player, PRYSIN_KEY), rovin: carries(player, ROVIN_KEY), traiborn: carries(player, TRAIBORN_KEY) },
        owned: { drain: owns(player, PRYSIN_KEY), rovin: owns(player, ROVIN_KEY), traiborn: owns(player, TRAIBORN_KEY) },
        bonesNeeded: bonesBegun ? bonesStillNeeded(stage) : null,
    });
};

export const DEMON_SLAYER_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to the ${red('Gypsy')} in the ${red('tent')}\nin ${red("Varrock's main square")}`,
        '',
        `I must be able to defeat an apocalyptic demon!`,
    ),
    [Stage.talkedAris]: journal(fortune, needSilverlight, `I should ask ${red('Sir Prysin')} in ${red('Varrock Palace')} where it is.`),
    // Stages 2 to 28 alike: the keys decide
    [Stage.keyHunt]: keyHuntOf,
    [Stage.silverlight]: journal(
        fortune,
        reclaimed,
        `Now I should go to the stone circle south of the city and\ndestroy ${red('Delrith')} using ${red('Silverlight')}!`,
    ),
    complete: journal(
        fortune,
        '',
        reclaimed,
        done(`Using its power I managed to destroy the demon Delrith\nlike the great hero Wally did many years before.`),
        '',
        QUEST_COMPLETE,
    ),
};
