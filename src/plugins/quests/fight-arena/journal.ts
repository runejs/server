import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { QUEST_ID, Stage } from './stages';

/**
 * Lost City 377's arena_journal.rs2, line for line: its authors' port of the 2009 quest-journal screenshots
 * (Indio3/quest-journals, quest_arena). Its @dre@ is red here and its @str@ struck through; its lines, broken by hand
 * to the journal's width, are joined into paragraphs the journal wraps itself. Its "collossal" is the screenshots'.
 *
 * UNVERIFIED (FAR-6): that the journal read so in 2006. No film of the quest opens it; one of before 2008 that does would settle it.
 */

const metLadyServil = done(
    `I encountered a distraught Lady Servil who said that her son and husband have been kidnapped by the evil General Khazard, and are being forced to fight in his Fight Arena.`,
);
const keptOut = done(
    `I headed to the Arena to try and find Lady Servil's son and husband, but the guards wouldn't let me into the building.`,
);
const disguised = done(
    `Luckily I found some Khazard armour in a chest in a building on the north-east edge of the town. I used it to disguise myself as a guard so I could look around.`,
);
const tookKeys = done(`After plying one of the guards with some Khali Brew I was able to steal his keys.`);
const freedJeremy = done(`Jeremy told me that his father had been taken to fight in the Fight Arena. We went to the arena to save him.`);
const lockedUp = done(`I had to fight a large Ogre to stop it killing Sir Servil. When I'd defeated it, General Khazard had me locked up.`);
const scorpion = done(`I was led to the Fight Arena and forced to fight a collossal Scorpion.`);
const bouncer = done(`I defeated a giant Scorpion and a monstrous dog in the Fight Arena.`);
const ranAway = `General Khazard agreed to release the Servils. He challenged me to fight him, but I ran away.`;
const generalCame = done(
    `General Khazard released the Servils, but he was so angry that I'd killed his pet that he came to fight me himself.`,
);
const killedGeneral = done(`General Khazard was a tough foe, but I eventually killed him.`);
const thanked = done(`I then returned to Lady Servil and she thanked me for saving her family.`);

/** Everything up to the scorpion fight's start, struck through, which every later stage begins with. */
const upToTheScorpion = [metLadyServil, keptOut, disguised, tookKeys, freedJeremy, lockedUp];

/** The complete journal: whether the player ran from the General or killed him (377's stages 14 and 15). */
export const completeJournal = (defeatedGeneral: boolean): string =>
    journal(
        ...upToTheScorpion,
        scorpion,
        bouncer,
        ...(defeatedGeneral ? [generalCame, killedGeneral] : [done(ranAway)]),
        thanked,
        QUEST_COMPLETE,
    );

export const FIGHT_ARENA_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Lady Servil')} just ${red('North-West')} of the ${red('Khazard Port.')}`,
        `I must be able to defeat a ${red('level 137')} enemy.`,
    ),
    [Stage.started]: journal(metLadyServil, `I should go to the ${red('Fight Arena')} and try to find her family.`),
    [Stage.obtainedArmour]: journal(
        metLadyServil,
        keptOut,
        `Luckily I found some ${red('Khazard armour')} in a chest in a building on the north-east edge of the town.`,
    ),
    [Stage.spokenDrunkGuard]: journal(
        metLadyServil,
        keptOut,
        disguised,
        `One of the guards told me that he really likes ${red('Khali Brew')}.`,
    ),
    [Stage.givenKhaliBrew]: journal(
        metLadyServil,
        keptOut,
        disguised,
        tookKeys,
        `Now I've got the keys I should try to rescue ${red("Lady Servil's family")}.`,
    ),
    [Stage.enteredOgreFight]: journal(
        metLadyServil,
        keptOut,
        disguised,
        tookKeys,
        freedJeremy,
        `I need to protect ${red('Jeremy and his father')} from a huge ${red('Ogre.')}`,
    ),
    [Stage.defeatedOgre]: journal(
        metLadyServil,
        keptOut,
        disguised,
        tookKeys,
        freedJeremy,
        done(`I had to fight a large Ogre to stop it killing Sir Servil.`),
        `I should talk to ${red('Jeremy')} in the ${red('Fight Arena')}!`,
    ),
    [Stage.sentToJail]: journal(...upToTheScorpion, `I'm going to have to fight in the Arena!`),
    [Stage.defeatedScorpion]: journal(
        ...upToTheScorpion,
        scorpion,
        `After I'd defeated the Scorpion, ${red('General Khazard')} ordered me to fight his pet, ${red('Bouncer')}.`,
    ),
    [Stage.defeatedBouncer]: journal(
        ...upToTheScorpion,
        scorpion,
        bouncer,
        `${red('General Khazard')} agreed to release the ${red('Servils')}, but he wants to kill me himself! I can stay to fight him, or I can run away.`,
    ),
    [Stage.freedServils]: journal(
        ...upToTheScorpion,
        scorpion,
        bouncer,
        `${red('General Khazard')} agreed to release the Servils. He challenged me to fight him, but I ran away.`,
        `I should go and tell ${red('Lady Servil')} the good news.`,
    ),
    [Stage.defeatedGeneral]: journal(
        ...upToTheScorpion,
        scorpion,
        bouncer,
        generalCame,
        killedGeneral,
        `Now I should go and tell ${red('Lady Servil')} the good news.`,
    ),
    complete: (player: Player) => completeJournal(player.getQuest(QUEST_ID).metadata.defeatedGeneral === true),
};
