import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { CRAFTING_LEVEL, Stage, WOODCUTTING_LEVEL } from './stages';

/**
 * Lost City 377's zanaris_journal.rs2, each line broken where Jagex broke it: from pictures and films of the page at every stage
 * (spo3LQY3O9s, 25 May 2008, and the quest-journals archive among them).
 */
const somewhereThere = [
    done('According to one of the adventurers in Lumbridge Swamp'),
    done('the entrance to Zanaris is somewhere around there.'),
];
const foundLeprechaun = done('I found a Leprechaun hiding in a nearby tree.');
const toldOfTheShed = [
    done('He told me that the entrance to Zanaris is in the shed in'),
    done('Lumbridge swamp but only if I am carrying a Dramen Staff.'),
];
const guarded = done('The Dramen Tree was guarded by a powerful Tree Spirit.');
const upToTheTree = [...somewhereThere, foundLeprechaun, ...toldOfTheShed, guarded];
const staffCrafted = done('I cut a branch from the tree and crafted a Dramen Staff.');

const needs = (player: Player, skill: 'crafting' | 'woodcutting', level: number, name: string): string => {
    const line = `Level ${level} ${name}`;
    return player.skills.getLevel(skill, true) < level ? red(line) : done(line);
};

export const LOST_CITY_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player): string =>
        journal(
            'I can start this quest by speaking to the Adventurers in',
            'the Swamp just south of Lumbridge.',
            'To complete this quest I need:',
            needs(player, 'crafting', CRAFTING_LEVEL, 'Crafting'),
            needs(player, 'woodcutting', WOODCUTTING_LEVEL, 'Woodcutting'),
            `and be able to defeat a ${red('Level 101 Spirit without weapons')}`,
        ),
    [Stage.started]: journal(
        ...somewhereThere,
        `Apparently there is a ${red('leprechaun')} hiding in a ${red('tree')} nearby`,
        `who can tell me how to enter the ${red('Lost City of Zanaris')}`,
    ),
    [Stage.spokenToShamus]: journal(
        ...somewhereThere,
        foundLeprechaun,
        `He told me that the entrance to ${red('Zanaris')} is in the ${red('shed')} in`,
        `${red('Lumbridge swamp')} but only if I am carrying a ${red('Dramen Staff')}`,
        `I can find a ${red('Dramen Tree')} in a cave on ${red('Entrana')}`,
        'somewhere',
    ),
    [Stage.spiritDefeated]: journal(...upToTheTree, `With the ${red('Spirit')} defeated I can cut a ${red('branch')} from the tree`),
    [Stage.treeChopped]: journal(
        ...upToTheTree,
        done('I cut a branch from the tree.'),
        `I should ${red('craft')} the ${red('branch')} from the tree into a ${red('staff')}`,
    ),
    [Stage.staffMade]: journal(
        ...upToTheTree,
        staffCrafted,
        `I should enter ${red('Zanaris')} by going to the ${red('shed')} in ${red('Lumbridge')}`,
        `${red('Swamp')} while keeping the ${red('Dramen staff')} with me`,
    ),
    complete: journal(
        ...upToTheTree,
        staffCrafted,
        done('With the mystical Dramen Staff in my possession I was'),
        done('able to enter Zanaris through the shed in Lumbridge'),
        done('swamp'),
        '',
        QUEST_COMPLETE,
    ),
};
