import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 289's hauntedmine_journal.rs2, line for line, but for two slips of its typing ("Saradominst", "a thin tunnel high mountains"), for which
 * stand RuneScape's words (JN-1).
 *
 * UNVERIFIED (CQ-104): all of it. Lost City has the pages from Old School, but for the one before the start, which is from a film, and says
 * itself that breaks are guessed. A picture of each would settle it.
 */
const met = done(
    'I met a fanatic Saradominist just outside the Morytanian\nmines. He told me that the mines had been sealed, but\ncontained within them crystals of a great power over evil.',
);
const gotIn = done('I managed to get into the mines via a thin tunnel high\nup in the mountains.');
const mustGoDown = done('Now I must reach the lower levels where apparently the\ncrystals can be found.');
const startedLift = done('I managed to start the lift which allowed me to get to the lower\nlevels.');
const searchesOn = done('Now I can continue my search for the crystals.');
const broughtLight = done(
    'The lower levels of the mine were too dark to navigate.\nI had to use a glowing fungus from the upper levels to light\nthe way.',
);
const foughtForKey = done('I found a key in the lower levels. I had to fight a powerful\nghost who tried to prevent me from taking it.');

const belowGround = [met, gotIn, mustGoDown];
const downTheLift = [...belowGround, startedLift];
const inTheLight = [...downTheLift, searchesOn, broughtLight];
const searching = `Now I can continue my ${red('search')} for the ${red('crystals')}.`;

const needs = (player: Player, has: boolean, what: string): string => (has ? done(what) : red(what));

export const HAUNTED_MINE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) =>
        journal(
            `I can start this quest by speaking to the ${red('Saradominist\nZealot')} outside the ${red('mines of Morytania.')}`,
            'To complete this quest I need:',
            needs(player, player.skills.getLevel('agility') >= 15, 'Level 15 Agility.'),
            needs(player, player.skills.getLevel('crafting') >= 35, 'Level 35 Crafting.'),
            needs(player, questProgressOf(player, 'rs:priest_in_peril') === 'complete', 'Access to Morytania.'),
            `I must be able to ${red('defeat a level 95 enemy.')}`,
        ),
    [Stage.started]: journal(
        met,
        `I need to find ${red('some way')}, other than the sealed main entrance,\n${red('to get into the mines.')}`,
    ),
    [Stage.foundEntrance]: journal(
        met,
        gotIn,
        `Now I must reach the ${red('lower levels')} where apparently the\n${red('crystals')} can be found.`,
    ),
    [Stage.foundLift]: journal(
        ...belowGround,
        `I have found a ${red('lift')} that looks promising, but the ${red('mechanism')}\nrequires a ${red('key')} to be started.`,
    ),
    [Stage.rodeLift]: journal(...downTheLift, `Now I can continue my search for the ${red('crystals')}.`),
    [Stage.foundDarkness]: journal(
        ...downTheLift,
        searchesOn,
        `The mines are ${red('too dark')} to ${red('navigate')} at this ${red('level')}.\nUnfortunately the area is ${red('flooded')}, so it won't be possible to\n${red('light')} a ${red('fire')} down here. I need to find some other ${red('source of\nlight')}.`,
    ),
    [Stage.broughtLight]: journal(...inTheLight, searching),
    [Stage.metDayth]: journal(...inTheLight, searching),
    [Stage.beatDayth]: journal(...inTheLight, foughtForKey, `I should now find where to use this ${red('key')}.`),
    [Stage.foundCrystals]: journal(
        ...inTheLight,
        foughtForKey,
        `I used this ${red('key')} to reach the ${red('legendary crystals')}, now I just\nneed to find some way to ${red('make use of them')}.`,
    ),
    complete: journal(
        ...inTheLight,
        foughtForKey,
        done('I used this key to reach the legendary crystals, from which I\ncut a salve shard to aid in fighting the undead.'),
        '',
        QUEST_COMPLETE,
        '',
        // Lost City goes on: "and will now be able to enter Tarn's Lair!", which came in 2007
        "I've created a Salve Amulet, which greatly enhances my\nability to fight undead, gained 2 Quest Points.",
    ),
};
