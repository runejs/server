import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { ALL_SHAMANS, Asked, Stage, countOf, has, stageOf, stateOf } from './stages';
import {
    Crystal,
    DRAGON_BONES,
    NAILS,
    OGRE_POTION,
    OGS_GOLD,
    RELIC,
    ROCK_CAKE,
    SKAVID_MAP,
    TOOTH,
    holds,
    holdsAllCrystals,
} from './things';

/** Lost City 377's itwatchtower_journal.rs2, a line there a line here. UNVERIFIED (MT-92): every page; it is put together from Old School and RuneScape 3, by its own notes. */
const NEEDS = [
    ['magic', 14, 'Magic'],
    ['mining', 40, 'Mining'],
    ['herblore', 14, 'Herblore'],
    ['thieving', 15, 'Thieving'],
    ['agility', 25, 'Agility'],
] as const;
const lines = (...parts: (string | false)[]): string => journal(...parts.filter((part): part is string => part !== false));

const FRIENDSHIP = `The north west guard wants a ${red('sign of friendship.')}`;
const SURPRISE = `The north-east guard wants ${red('a surprise gift.')}`;
const wallWaits = (player: Player): boolean => countOf(player, 'wall') === Asked.waits;
const notBegun = (player: Player): string =>
    lines(
        `I can start this quest by speaking to the ${red('Watchtower')}`,
        `${red('wizard')} on the top floor of Yanille's ${red('Watchtower')}.`,
        '',
        'To complete this quest I need:',
        ...NEEDS.map(([skill, level, called]) => (player.skills.getLevel(skill, true) < level ? red : done)(`Level ${level} ${called}`)),
        has(player, 'toldOfRelic') && FRIENDSHIP,
        wallWaits(player) && SURPRISE,
    );

const ACCEPTED = `I accepted the challenge of finding the lost`;
const searching = (player: Player): string =>
    holds(player, NAILS)
        ? lines(
              `${ACCEPTED} ${red('crystals.')}`,
              `I found some ${red('fingernails')} as evidence. I should take them to`,
              `the ${red('Watchtower wizard')} in the Watchtower.`,
          )
        : lines(
              `${ACCEPTED} ${red('crystals.')}`,
              `I need to ${red('find evidence')} of what's happened. It has been`,
              `suggested I try searching the ${red('bushes')} near the`,
              'Watchtower.',
          );
const FOUND_NAILS = [
    done(`${ACCEPTED} crystals.`),
    done('I found some fingernails as evidence. I should take them to'),
    done('the Watchtower wizard.'),
];

/** What a chief wants: asked and wanting it, holding it, or paid. */
const chief = (isPaid: boolean, isAsked: boolean, holdsIt: boolean, paid: string, holding: string[], wants: string): string[] =>
    isPaid ? [done(paid)] : !isAsked ? [] : holdsIt ? holding : [wants];
const amongOgres = (player: Player): string =>
    lines(
        ...FOUND_NAILS,
        '',
        `Now I need to ${red('deal with the tribal ogres.')}`,
        '',
        'I should search the area to see if I can find any ogre and',
        'try and communicate with the leaders.',
        ...chief(
            has(player, 'helpedOg'),
            has(player, 'metOg'),
            holds(player, OGS_GOLD),
            `I returned Og's stolen gold.`,
            [`I have Og's ${red('stolen gold')}; I should give it to ${red('Og')} for a`, 'reward.'],
            `Og wants me to ${red('retrieve his stolen gold')} from Toban.`,
        ),
        ...chief(
            countOf(player, 'grew') === Asked.given,
            countOf(player, 'grew') === Asked.waits,
            holds(player, TOOTH),
            `I knocked out one of Gorad's teeth and gave it to Grew.`,
            [`I have ${red(`one of Gorad's teeth`)}; I should give it to ${red('Grew')} for a`, 'reward.'],
            `Grew wants me to give him ${red(`one of Gorad's teeth.`)}`,
        ),
        ...chief(
            has(player, 'helpedToban'),
            has(player, 'metToban'),
            holds(player, DRAGON_BONES),
            'I gave the bones to Toban.',
            [`I have the ${red('dragon bones')}; I should give them to ${red('Toban')} for a`, 'reward.'],
            `Toban wants the ${red('bones of an adult dragon.')}`,
        ),
        ...chief(
            stageOf(player) >= Stage.gaveRelic,
            has(player, 'toldOfRelic'),
            holds(player, RELIC),
            'I gave the ogre relic to the north west guard.',
            [FRIENDSHIP, `I wonder if this ${red('relic')} will do...`],
            FRIENDSHIP,
        ),
        ...chief(
            countOf(player, 'wall') === Asked.given,
            wallWaits(player),
            holds(player, ROCK_CAKE),
            'I gave the north-east guard a rock cake.',
            [SURPRISE, `I have a ${red('rock cake')} that is very surprising.`, 'I wonder if it will do...'],
            SURPRISE,
        ),
        stageOf(player) === Stage.heardRiddle && `Some guards gave me a ${red('puzzle to solve.')}`,
    );

const inCaves = (player: Player): string =>
    lines(
        ...FOUND_NAILS,
        '',
        done(`I have solved the guard's puzzle.`),
        `I was given ${red('a map')} by the guard.`,
        ...(holds(player, SKAVID_MAP)
            ? ['I have it with me now, so I can navigate the skavid caves.']
            : ['I do not have the map with me now, so I cannot navigate', 'the caves.']),
        `I need to ${red('search the skavid caves.')}`,
        ...(has(player, 'knowsWords') ? ['', 'I have been taught a few words of the skavid language:', '', 'ar, nod, gor, ig, cur'] : []),
        ...(has(player, 'ig') ? ['', red(`'Cur bidith' - 'Ig'`)] : []),
        ...(has(player, 'ar') ? ['', red(`'Gor cur' - 'Ar'`)] : []),
        ...(has(player, 'cur') ? ['', red(`'Bidith tanath' - 'Cur'`)] : []),
        ...(has(player, 'nod') ? ['', red(`'Gor nod' - 'Nod'/'Tanath'`)] : []),
    );

const PAST_SKAVIDS = [
    ...FOUND_NAILS,
    '',
    done('I was given a map by the guard.'),
    done('I need to search the skavid caves.'),
    '',
    done('I found my way into the skavid caves.'),
];
const PAST_GUARD = [...PAST_SKAVIDS, done('I used some cave nightshade to distract the guard.')];
const SHAMANS_FOUND = [
    ...PAST_GUARD,
    '',
    done('I need to defeat the ogre shamans and find the other'),
    done('crystals.'),
    done('I tried to defeat the shamans, but they are protected'),
    done('by powerful magics! I should speak with the Watchtower'),
    done('wizard to see if he has any advice for me.'),
];
const POTION_MADE = [
    ...SHAMANS_FOUND,
    '',
    done('I have made the ogre potion.'),
    done('I gave the potion to the wizard.'),
    done('He infused it into a magic ogre potion.'),
    done('I need to defeat the ogre shamans.'),
    '',
];
const SHAMANS_GONE = [...POTION_MADE, done('I killed all the ogre shamans.'), ''];
const RETURN_CRYSTALS = 'I need to return all the crystals to the Watchtower wizard.';

const mixing = (player: Player): string =>
    lines(
        ...SHAMANS_FOUND,
        ...(holds(player, OGRE_POTION)
            ? ['', `I have made the ${red('ogre potion')}. I need to get it enchanted`, 'by the Watchtower wizard.']
            : [`I need to make the ${red('potion')} that will ${red('defeat the ogre')}`, `${red('shamans')}.`]),
    );
const killing = (player: Player): string => {
    const left = ALL_SHAMANS - countOf(player, 'shamans');
    if (left > 0) {
        return lines(...POTION_MADE, `Now I need to ${red(`kill ${left} ogre shaman(s).`)}`);
    }
    if (!holds(player, Crystal.rock)) {
        return lines(...SHAMANS_GONE, `Now the ${red('shamans')} are dead, I should be able to`, `${red('mine the Rock of Dalgroth')}.`);
    }
    return lines(
        ...SHAMANS_GONE,
        `I have ${red('mined the sacred rock')} and have taken the last`,
        red('crystal.'),
        ...(holdsAllCrystals(player)
            ? [`I need to ${red('return all the crystals to the Watchtower wizard.')}`]
            : [`I need to ${red('recover some of the crystals')} and take them`, 'to the Watchtower wizard.']),
    );
};

export const WATCH_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: notBegun,
    [Stage.started]: searching,
    ...Object.fromEntries([Stage.showedNails, Stage.hasRelic, Stage.gaveRelic, Stage.heardRiddle].map(stage => [stage, amongOgres])),
    [Stage.solvedRiddle]: inCaves,
    [Stage.hasSkavidCrystal]: lines(
        ...PAST_SKAVIDS,
        'I have been told that the other crystals are in the',
        `${red(`shamans' enclave`)}. I should speak to the ${red('Watchtower')}`,
        `${red('wizard')} to find out how to get in.`,
    ),
    [Stage.fedNightshade]: lines(
        ...PAST_GUARD,
        `I need to ${red('defeat the ogre shamans')} and ${red('find the other')}`,
        red('crystals.'),
    ),
    [Stage.knowsPotion]: mixing,
    [Stage.hasPotion]: killing,
    [Stage.showedCrystals]: lines(
        ...SHAMANS_GONE,
        done(RETURN_CRYSTALS),
        '',
        'I have taken the crystals to the Watchtower wizard. Now I',
        `need to throw the ${red('lever')} to ${red('activate the shield')}.`,
    ),
    complete: (player: Player) =>
        lines(
            ...SHAMANS_GONE,
            done(RETURN_CRYSTALS),
            '',
            done('I helped the Wizards in Yanille, and rescued the'),
            done('lost crystals.'),
            done('I defeated the ogres and their minions.'),
            done('My task here is done.'),
            '',
            QUEST_COMPLETE,
            ...(stateOf(player).hasReadScroll
                ? []
                : ['', `I have been given a ${red('spell scroll')} as a reward, which I need to`, 'read.']),
        ),
};
