import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { BLONDE_WIG, KeyStatus, type KeyStatusValue, PASTE, PINK_SKIRT, ROPE, Stage, keyStatusOf } from './stages';

/**
 * 2009scape's PrinceAliRescue journal on 2004scape's stages: its 30 (the key made) is 2004scape's 20 with the key
 * made, its 40 is 2004scape's 30 and 40 (the guard sober, then drunk), its 60 is 2004scape's 100. The struck line for a
 * key already collected is a guess: 2009scape's journal never shows one. Its lines that overwrote each other are
 * written whole.
 */

const hassan = done(`I started this quest by speaking to Hassan in Al-Kharid Palace. He told me I should speak to Osman the spymaster.`);
const osman = done(`I should go and speak to Osman for details on the quest.`);
const kidnapped = (village: string): string =>
    `${red('Prince Ali')} has been ${red('kidnapped')} but luckily the spy ${red('Leela')} has found he is being held near ${red(village)} I will need to ${red('disguise')} the ${red('Prince')} and ${red('tie')} up his ${red('captor')} to ${red('free')} him from their ${red('clutches.')}`;
const kidnappedDone = done(
    `Prince Ali has been kidnapped but luckily the spy Leela has found he is being held near Draynor Village. I will need to disguise the Prince and tie up his captor to free him from their clutches.`,
);
const guardDrunk = done(`I also had to prevent the Guard from seeing that I was up to, by getting him drunk.`);
const keliTied = done(`With the guard disposed of, I used my rope to tie up Lady Keli in a cupboard, so I could disguise the Prince.`);
const princeEscaped = done(
    `I then used a wig, and some skin paste to make the prince look like Lady Keli so he could escape to his freedom with Leela after unlocking his cell door.`,
);
const kit = `the ${red('Skin Potion')}, ${red('Pink Skirt')}, ${red('Rope')}, ${red('Blonde Wig')} and ${red('Cell Key')} to free ${red('Prince Ali')} from his cell somehow.`;

const keyLine = (status: KeyStatusValue): string => {
    if (status === KeyStatus.made) {
        return `I have duplicated a key, I need to get it from ${red('Leela.')}`;
    }
    if (status === KeyStatus.claimed) {
        return done(`I have duplicated a key, I need to get it from Leela.`);
    }
    return `Get a ${red('duplicate')} of the ${red('key')} that is ${red('imprisoning')} the ${red('prince.')}`;
};

/** The rescue kit's lines, each struck while the player carries the piece. */
const kitLines = (carrying: (itemKey: string) => boolean): string[] => [
    carrying(ROPE) ? done(`I have some rope with me.`) : `Get some ${red('rope')} to tie up the Princes' ${red('kidnapper.')}`,
    carrying(PASTE)
        ? done(`I have some skin paste suitable for disguise with me.`)
        : `Get something to ${red('colour')} the ${red("Princes' skin")} as a ${red('disguise.')}`,
    carrying(PINK_SKIRT)
        ? done(`I have a skirt suitable for a disguise with me.`)
        : `Get a ${red('skirt')} similar to his ${red('kidnapper')} as ${red('disguise.')}`,
    carrying(BLONDE_WIG)
        ? done(`I have a wig suitable for disguise with me.`)
        : `Get a ${red('Wig')} to ${red('help disguise')} the ${red('prince.')}`,
];

/** The journal while Osman's instructions are being followed, by what the player has of the kit. */
export const gatheringJournal = (status: KeyStatusValue, carrying: (itemKey: string) => boolean): string =>
    journal(
        hassan,
        osman,
        // 2009scape's own lower case before the key is made, the authentic typo
        kidnapped(status === KeyStatus.none ? 'draynor village.' : 'Draynor Village.'),
        `To do this I should:-`,
        `Talk to ${red('Leela')} near ${red('Draynor Village')} for advice.`,
        keyLine(status),
        ...kitLines(carrying),
    );

export const PRINCE_ALI_RESCUE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(`I can start this quest by speaking to ${red('Hassan')} at the palace in ${red('Al-Kharid.')}`),
    [Stage.started]: journal(hassan, `I should go and speak to ${red('Osman')} for details on the quest.`),
    [Stage.spokenOsman]: (player: Player) => gatheringJournal(keyStatusOf(player), item => player.inventory.has(item)),
    [Stage.prepFinished]: journal(hassan, osman, `Do something to prevent ${red('Joe the Guard')} seeing the escape.`, `Use ${kit}`),
    [Stage.guardDrunk]: journal(
        hassan,
        osman,
        kidnappedDone,
        guardDrunk,
        `With the guard out of the way, all I have to do now is use ${kit}`,
    ),
    [Stage.tiedKeli]: journal(
        hassan,
        osman,
        kidnappedDone,
        guardDrunk,
        keliTied,
        `I need to ${red('unlock the cell door')} and then give the Prince the ${red('Pink Skirt')}, the ${red('Skin Paste')} and the ${red('Blonde Wig')} so that they can safely ${red('escape')} disguised as ${red('Lady Keli.')}`,
    ),
    [Stage.saved]: journal(
        hassan,
        osman,
        kidnappedDone,
        guardDrunk,
        keliTied,
        princeEscaped,
        `I should return to ${red('Hassan')} to claim my reward.`,
    ),
    complete: journal(
        hassan,
        osman,
        kidnappedDone,
        guardDrunk,
        keliTied,
        princeEscaped,
        done(
            `Hassan the chancellor rewarded me for all of my help. I am now a friend of Al-Kharid and may pass through the gate leading between Lumbridge and Al-Kharid for free.`,
        ),
        QUEST_COMPLETE,
    ),
};
