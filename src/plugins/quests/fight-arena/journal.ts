import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { QUEST_ID, Stage, inArena } from './stages';

/**
 * The journal as films of the restored game of August 2007 show it, page by page, with Jagex's own line breaks: NHsQfeSPUb0,
 * IOFokveRlxo, 2xqoF1oxVMM, Oltfw1gvWjQ and DMYjQrzmBT8 (pictures of them in Indio3/quest-journals, quest_arena), and Y6eWjQnV4Mo
 * of 3 June 2007 at 6:54. Lost City 377's arena_journal.rs2 has the same words, but keeps the scorpion's line beside the one
 * that takes its place when Bouncer is dead. "collossal" is Jagex's.
 *
 * With the General after them, the player who still stands in the arena reads that they can stay or run (Y6eWjQnV4Mo, after
 * Justin's farewell), and the one outside it that they ran (NHsQfeSPUb0).
 *
 * UNVERIFIED (FAR-6): that where the player stands is what tells the two apart, and two pages no film before the rework of the
 * quest shows: the one between the ogre and the cells, and the whole of the finished quest's.
 */

/** Paragraphs with an empty line between them. */
const page = (...paragraphs: string[]): string => journal(...paragraphs.flatMap((text, index) => (index === 0 ? [text] : ['', text])));

const metLadyServil = done(
    `I encountered a distraught Lady Servil who said that her\nson and husband have been kidnapped by the evil General\nKhazard, and are being forced to fight in his Fight Arena.`,
);
const keptOut = done(
    `I headed to the Arena to try and find Lady Servil's son and\nhusband, but the guards wouldn't let me into the building.`,
);
const disguised = done(
    `Luckily I found some Khazard armour in a chest in a\nbuilding on the north-east edge of the town. I used it to\ndisguise myself as a guard so I could look around.`,
);
const tookKeys = done(`After plying one of the guards with some Khali Brew I was\nable to steal his keys.`);
const freedJeremy = done(`Jeremy told me that his father had been taken to fight in\nthe Fight Arena. We went to the arena to save him.`);
const lockedUp = done(
    `I had to fight a large Ogre to stop it killing Sir Servil. When\nI'd defeated it, General Khazard had me locked up.`,
);
const scorpion = done(`I was led to the Fight Arena and forced to fight a collossal\nScorpion.`);
const scorpionAndBouncer = done(`I defeated a giant Scorpion and a monstrous dog in the\nFight Arena.`);
const generalCame = done(
    `General Khazard released the Servils, but he was so angry\nthat I'd killed his pet that he came to fight me himself.`,
);
const killedGeneral = done(`General Khazard was a tough foe, but I eventually killed\nhim.`);
const thanked = done(`I then returned to Lady Servil and she thanked me for\nsaving her family.`);

/** Everything up to the scorpion fight's start, struck through, which every later stage begins with. */
const upToTheScorpion = [metLadyServil, keptOut, disguised, tookKeys, freedJeremy, lockedUp];

const stayOrRun = page(
    ...upToTheScorpion,
    scorpionAndBouncer,
    `${red('General Khazard')} agreed to release the ${red('Servils')}, but he\nwants to kill me himself! I can stay to fight him, or I can run\naway.`,
);
const ranAway = page(
    ...upToTheScorpion,
    scorpionAndBouncer,
    `${red('General Khazard')} agreed to release the ${red('Servils')}. He\nchallenged me to fight him, but I ran away.\nI should go and tell ${red('Lady Servil')} the good news.`,
);

/** The complete journal: whether the player ran from the General or killed him (377's stages 14 and 15). */
export const completeJournal = (defeatedGeneral: boolean): string =>
    page(
        ...upToTheScorpion,
        scorpionAndBouncer,
        ...(defeatedGeneral
            ? [generalCame, killedGeneral]
            : [done(`General Khazard agreed to release the Servils. He\nchallenged me to fight him, but I ran away.`)]),
        thanked,
        QUEST_COMPLETE,
    );

export const FIGHT_ARENA_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: page(
        `I can start this quest by speaking to ${red('Lady Servil')} just\n${red('North-West')} of the ${red('Khazard Port.')}`,
        // UNVERIFIED (CQ-96): Oltfw1gvWjQ, 0:02, has no full stop here; Lost City 377 has one
        `I must be able to defeat a ${red('level 137')} enemy`,
    ),
    [Stage.started]: page(metLadyServil, `I should go to the ${red('Fight Arena')} and try to find her family.`),
    [Stage.obtainedArmour]: page(
        metLadyServil,
        keptOut,
        `Luckily I found some ${red('Khazard armour')} in a chest in a\nbuilding on the north-east edge of the town.`,
    ),
    [Stage.spokenDrunkGuard]: page(
        metLadyServil,
        keptOut,
        disguised,
        `One of the guards told me that he really likes ${red('Khali Brew')}.`,
    ),
    [Stage.givenKhaliBrew]: page(
        metLadyServil,
        keptOut,
        disguised,
        tookKeys,
        `Now I've got the keys I should try to rescue ${red("Lady Servil's\nfamily")}.`,
    ),
    [Stage.enteredOgreFight]: page(
        metLadyServil,
        keptOut,
        disguised,
        tookKeys,
        freedJeremy,
        `I need to protect ${red('Jeremy and his father')} from a huge ${red('Ogre.')}`,
    ),
    [Stage.defeatedOgre]: page(
        metLadyServil,
        keptOut,
        disguised,
        tookKeys,
        freedJeremy,
        done(`I had to fight a large Ogre to stop it killing Sir Servil.`),
        `I should talk to ${red('Jeremy')} in the ${red('Fight Arena')}!`,
    ),
    [Stage.sentToJail]: page(...upToTheScorpion, `I'm going to have to fight in the Arena!`),
    [Stage.defeatedScorpion]: page(
        ...upToTheScorpion,
        scorpion,
        `After I'd defeated the Scorpion, ${red('General Khazard')} ordered\nme to fight his pet, ${red('Bouncer')}.`,
    ),
    [Stage.defeatedBouncer]: stayOrRun,
    [Stage.freedServils]: (player: Player) => (inArena(player.position) ? stayOrRun : ranAway),
    [Stage.defeatedGeneral]: page(
        ...upToTheScorpion,
        scorpionAndBouncer,
        generalCame,
        `${killedGeneral}\nNow I should go and tell ${red('Lady Servil')} the good news.`,
    ),
    complete: (player: Player) => completeJournal(player.getQuest(QUEST_ID).metadata.defeatedGeneral === true),
};
