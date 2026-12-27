import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage, THIEVING_NEEDED, hasFound, hasTotem } from './stages';

/**
 * Lost City 377's totem_journal.rs2, which has it from films of Old School and one picture.
 *
 * UNVERIFIED (CQ-116): every page: none of 2006 is known. A picture of each would settle it.
 */
const agreed = done('I agreed to help Kangai Mau on Brimhaven recover the\ntribal totem stolen from his village by Lord Handelmort.');
const swapped = done(
    "I found a package due for delivery to Lord Handelmort at\nthe R.P.D.T. depot, and swapped the label for the Wizard\nCromperty's experimental teleport block.",
);
const inside = done('I got the R.P.D.T. men to deliver the teleport block to Lord\nHandelmort and teleported myself inside.');

const toDo = (player: Player): string => {
    if (!hasFound(player, 'openedLock')) {
        return `I need to find the combination for the ${red('security door')}.`;
    }
    const next = hasTotem(player)
        ? `I should take the ${red('tribal totem')} back to ${red('Kangai Mau in')}\n${red('Brimhaven')} and claim my ${red('reward')} for helping his tribe`
        : `I should find the ${red('Tribal Totem')} and return it!`;
    return journal(done('I worked out the combination for the door.'), next);
};

export const TOTEM_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) => {
        const level = `Level ${THIEVING_NEEDED} Thieving`;
        return journal(
            `I can start this quest by speaking to ${red('Kangai Mau')} in ${red('the')}\n${red('Shrimp & Parrot')} restaurant in ${red('Brimhaven')}`,
            'To complete this quest I need:',
            player.skills.thieving.levelForExp < THIEVING_NEEDED ? red(level) : done(level),
        );
    },
    [Stage.started]: journal(agreed, `I need to get into ${red('Lord Handelmorts Mansion')} in\n${red('Ardougne')}`),
    [Stage.swappedLabel]: journal(agreed, swapped, `I should get the ${red('R.P.D.T. men')} to deliver the crate now.`),
    [Stage.delivered]: journal(
        agreed,
        swapped,
        done('I got the R.P.D.T. men to deliver the teleport block.'),
        `I should get ${red('Wizard Cromperty')} to teleport me inside now.`,
    ),
    [Stage.insideMansion]: (player: Player) => journal(agreed, swapped, inside, toDo(player)),
    complete: journal(
        agreed,
        swapped,
        inside,
        done(
            'After bypassing the traps and security inside the\nmansion I was able to reclaim the totem, and take it\nback to Kangai Mau, who rewarded me for all of my help.',
        ),
        '',
        QUEST_COMPLETE,
    ),
};
