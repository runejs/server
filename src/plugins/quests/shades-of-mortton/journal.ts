import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { PYRE_LOGS, SHADES } from './pyre-logs';
import { DIARY, LOAR_REMAINS, OLIVE_OIL, ONE_SHADE, Stage, stageOf, stateOf } from './stages';

/**
 * Lost City 289's mortton_journal.rs2, whose lines are off films; with timber beams, which came in May 2006, for its planks and nails.
 *
 * UNVERIFIED (CQ-111 j): the two lines that name what the temple is built of. Lost City marks its own as a guess, and Ulsquire names beams for
 * planks since. A film of the journal of 2006 or 2007 with the temple begun would settle it.
 */
const BEHIND: [number, string][] = [
    [Stage.readDiary, "I can start this quest by exploring the town of Mort'ton\nwhich is accessible from the southern edge of Mort Myre."],
    [
        Stage.madeSerum,
        "I made my way down through Mort Myre and found the town\nof Mort'ton. I discovered a diary which had some notes on\na special serum in it. I made the serum.",
    ],
    [
        Stage.killsShades,
        "I made serum 207 from tarromin, water and ashes by using\nHerbi Flax's diary. I wonder what the serum is used for?",
    ],
    [Stage.killsShades, "I used the serum on a local NPC and I've been able to ask\na few questions about the place."],
    [Stage.killsShades + ONE_SHADE, 'I talked to Razmire Keelgan and he asked me to kill five\nshades for him. He seems to hate them!'],
    [Stage.remainsToRazmire, "I've killed five shades and showed the remains to Razmire."],
    [Stage.remainsToRazmire, 'Razmire told me to show the remains to Ulsquire.'],
    [Stage.remainsToUlsquire, 'I showed Ulsquire the shade remains and he gave me some\ninformation which may be useful.'],
    [
        Stage.rebuildsTemple,
        "Ulsquire seems to know a lot about this area, he's quite\ninterested in 'Flaemtaer temple' and wishes he could\nrebuild it.",
    ],
    [Stage.mayLightAltar, 'I helped rebuild the temple using limestone bricks, timber\nbeams and swamp paste.'],
    [
        Stage.hasSacredOil,
        'When all of the temple walls were rebuilt, a fire altar\nappeared. The flame from the altar was sacred.\nI placed a flask of olive oil in the flame and it became\nsacred oil.',
    ],
    [Stage.hasPyreLogs, 'I used sacred oil on logs turning them into pyre logs.'],
    [Stage.logsOnPyre, 'I placed some pyre logs onto a funeral pyre.'],
    [Stage.litPyre, 'I placed the shade remains on the pyre and set it on fire in\norder to put the Shades to rest.'],
];

const COUNT = ['', 'one', 'two', 'three', 'four'];

const withDiary = (player: Player): string => {
    const found = `I made my way down through ${red('Mort Myre')} and I found the town of ${red("Mort'ton")}.`;
    if (player.bank.has(DIARY)) {
        return `${found} I discovered a ${red('diary')} which had some interesting ${red('notes')} in it, I placed the book in my ${red('bank')}.`;
    }
    return player.inventory.has(DIARY)
        ? `${found} I've found a ${red('diary')} which has some interesting ${red('notes')} in it. Perhaps this can help me?`
        : `${found} I discovered a ${red('diary')} which had some interesting ${red('notes')} in it. Maybe it was important?`;
};

const withSerum = (player: Player): string => {
    const { curedOnce } = stateOf(player);
    return curedOnce.razmire || curedOnce.ulsquire
        ? journal(
              done("I made serum 207 from tarromin, water and ashes by\nusing Herbi Flax's diary. I wonder what the serum is used\nfor?"),
              `I used the ${red('serum')} on a local NPC and I've been able to ask a few questions about the place.`,
          )
        : `I made ${red('serum 207')} from tarromin, water and ashes by using ${red("Herbi Flax's")} diary. I wonder what the ${red('serum')} is used for?`;
};

const withPyreLogs = (player: Player): string => {
    const hasRemains = Object.values(SHADES).some(({ remains }) => player.inventory.has(remains));
    const hasLogs = PYRE_LOGS.some(({ pyreLogs }) => player.inventory.has(pyreLogs));
    if (hasRemains && hasLogs) {
        return journal(
            done('Maybe the pyre logs are connected to the Shade remains?'),
            `I have some ${red('Shade')} remains and I have some ${red('pyre logs')}, I can now try to put a ${red('shades')} spirit to rest.`,
        );
    }
    if (hasRemains) {
        return `I have some ${red('Shade')} remains, I need to find a way to put its ${red('spirit')} to rest.`;
    }
    return hasLogs
        ? `I have some ${red('pyre logs')}, perhaps I can use these somehow to put a ${red('Shades spirit')} to rest.`
        : `Maybe the ${red('pyre logs')} are connected to the ${red('Shade')} remains?`;
};

const building = (player: Player): string => {
    const begun = `I've started ${red('rebuilding')} the ${red('temple')} using ${red('limestone bricks')}, ${red('timber beams')} and ${red('swamp paste')}. I wonder what ${red('power')} the ${red('temple')} has, if any?`;
    return OLIVE_OIL.some(oil => player.inventory.has(oil))
        ? journal(
              begun,
              `I have some ${red('olive oil')} which ${red('Ulsquire')} said may be useful when the ${red('temple')} is constructed.`,
          )
        : begun;
};

const NEXT: Record<number, string | ((player: Player) => string)> = {
    [Stage.readDiary]: withDiary,
    [Stage.madeSerum]: withSerum,
    [Stage.killsShades]: journal(
        `I talked to ${red('Razmire Keelgan')} and he asked me to kill ${red('five shades')} for him. He seems to hate them!`,
        `I have to kill ${red('five')} shades.`,
    ),
    [Stage.killedFive]: `I've killed all ${red('five shades')}, I should return to ${red('Razmire')} now.`,
    [Stage.remainsToRazmire]: `I should show the ${red('shade')} remains to ${red('Ulsquire')}.`,
    [Stage.remainsToUlsquire]: `${red('Ulsquire')} seems to know a lot about this area, maybe if I ${red('investigate')} around here a little more I can help the locals.`,
    [Stage.knowsOfTemple]: `${red('Ulsquire')} seems to know a lot about this area, he's quite interested in ${red("'Flaemtaer temple'")} and wishes he could rebuild it.`,
    [Stage.rebuildsTemple]: building,
    [Stage.mayLightAltar]: `There must be some way to make use of the ${red('altar')} that appears in the ${red('middle')} of the ${red('temple')}.`,
    [Stage.hasSacredOil]: `${red('Ulsquire')} said something about putting the ${red('Shades')} to rest by giving them a ${red('holy cremation')}, maybe this ${red('oil')} can help?`,
    [Stage.hasPyreLogs]: withPyreLogs,
    [Stage.logsOnPyre]: `I need to put the ${red('shade remains')} on the ${red('funeral pyre')} and then ${red('light')} it in order to put the ${red('shade spirit')} to rest.`,
    [Stage.litPyre]: `The ${red('shades spirit')} was released, I should tell ${red('Ulsquire')}.`,
};

const shadesKilled = (stage: number): string => {
    const killed = (stage - Stage.killsShades) / ONE_SHADE;
    return `I've killed ${red(COUNT[killed])} ${killed === 1 ? 'shade' : 'shades'}, I need to kill another ${red(COUNT[5 - killed])}.`;
};

const page = (player: Player): string => {
    const stage = stageOf(player);
    const next = NEXT[stage] ?? shadesKilled(stage);
    return journal(
        ...BEHIND.filter(([from]) => stage >= from).map(([, line]) => done(line)),
        typeof next === 'function' ? next(player) : next,
    );
};

const WITH_PAGES = Object.values(Stage).filter(stage => stage !== Stage.notStarted);
const WHILE_KILLING = Object.keys(COUNT)
    .slice(1)
    .map(killed => Stage.killsShades + Number(killed) * ONE_SHADE);

export const MORTTON_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: `I can start this quest by exploring the town of ${red("Mort'ton")} which is accessible from the southern edge of ${red('Mort Myre')}.`,
    ...Object.fromEntries([...WITH_PAGES, ...WHILE_KILLING].map(stage => [stage, page])),
    complete: journal(
        done(
            "I travelled to the town of Mort'ton where the people had an\naffliction. I found the diary of 'Herbi Flax' and managed to\nwork out the ingredients for a special serum. The serum\nworked on the afflicted and I was able to speak to several\nvillagers.",
        ),
        done(
            'After slaying five shades and helping to rebuild a sacred\ntemple, I was able to put the shades spirits to rest. The\ntown has pretty much returned to normal, except for all the\nshade activity, but now I have a way to put the shades\nspirits to rest and gain access to their treasure filled lairs!',
        ),
        '',
        QUEST_COMPLETE,
    ),
};
