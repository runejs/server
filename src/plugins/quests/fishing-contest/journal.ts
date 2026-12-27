import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 377's fishingcompo_journal.rs2, which has each page from a picture of Old School's, breaks and all.
 *
 * UNVERIFIED (MF-195): that they were so in 2006. A picture of then would settle it.
 */
const LEVEL = 10;
const wantsLevel = 'I must have level 10 fishing.';
const mayUseTunnel = done(
    'The Dwarves will let me use the tunnel through White Wolf\nMountain if I can win the Hemenster Fishing Competition.',
);
const spotBy = (where: string): string =>
    journal(
        mayUseTunnel,
        `My ${red('fishing spot')} in the contest is ${red(`next to the ${where}`)}\nI need to catch the ${red('biggest fish')} to win!`,
    );

export const CONTEST_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player): string =>
        journal(
            `I can start this quest by speaking to the ${red('Dwarves')} at the\ntunnel entrances on either side of ${red('White Wolf Mountain')}.`,
            player.skills.fishing.levelForExp >= LEVEL ? done(wantsLevel) : red(wantsLevel),
        ),
    [Stage.hasPass]: journal(
        mayUseTunnel,
        `They gave me a ${red('Fishing Contest Pass')} to enter the contest.\nI need to bring them back the ${red('Hemenster Fishing Trophy')}`,
    ),
    [Stage.fishesByWillow]: spotBy('willow tree'),
    [Stage.fishesByPipes]: spotBy('pipes'),
    [Stage.hasWon]: journal(
        mayUseTunnel,
        done('I easily won the contest by catching some Giant Carp.'),
        `I should take the ${red('Trophy')} back to the ${red('Dwarf')} at the side of\n${red('White Wolf Mountain')} and claim my ${red('reward')}`,
    ),
    complete: journal(
        'The Dwarves wanted me to earn their friendship by\nwinning the Hemenster Fishing Competition.',
        'I scared away a vampire with some garlic and easily won the\ncontest by catching some Giant Carp.',
        'As a reward for getting the Fishing Competition Trophy the\nDwarves will let me use their tunnel to travel quickly and\nsafely under White Wolf Mountain anytime I wish.',
        '',
        QUEST_COMPLETE,
    ),
};
