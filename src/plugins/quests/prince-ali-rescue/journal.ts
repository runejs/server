import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { BLONDE_WIG, KeyStatus, type KeyStatusValue, PASTE, PINK_SKIRT, ROPE, Stage, keyStatusOf } from './stages';

/**
 * 2009scape's PrinceAliRescue journal on 2004scape's stages: its 30 (the key made) is 2004scape's 20 with the key
 * made, its 40 is 2004scape's 30 and 40 (the guard sober, then drunk), its 60 is 2004scape's 100. Its lines that overwrote
 * each other are written whole. Where videos show the page it is theirs, line for line: the prince saved is
 * AYgahiNzRkw's (18 February 2007, 4:45), the kit gathered PaNzUDHr_JA's and Hq1GPDMUemA's (30 October 2008).
 */

const hassan = done(`I started this quest by speaking to Hassan in Al-Kharid\nPalace. He told me I should speak to Osman the spymaster.`);
const osman = done(`I should go and speak to Osman for details on the quest.`);
const kidnappedDone = done(
    `Prince Ali has been kidnapped but luckily the spy Leela has\nfound he is being held near Draynor Village. I will need to\ndisguise the Prince and tie up his captor to free him from\ntheir clutches.`,
);
const guardDrunk = done(`I also had to prevent the Guard from seeing what I was up\nto, by getting him drunk.`);
const keliTied = done(`With the guard disposed of, I used my rope to tie up Lady\nKeli in a cupboard, so I could disguise the Prince.`);
const princeEscaped = done(
    `I then used a wig, a skirt and some skin paste to make the\nprince look like Lady Keli so he could escape to his\nfreedom with Leela after unlocking his cell door.`,
);
const potionToWig = `the ${red('Skin Potion')}, ${red('Pink Skirt')}, ${red('Rope')}, ${red('Blonde Wig')}`;
const fromHisCell = `${red('Prince Ali')} from his cell somehow.`;

const keyLine = (status: KeyStatusValue): string => {
    if (status === KeyStatus.made) {
        return `I have duplicated a key, I need to get it from ${red('Leela')}.`;
    }
    // UNVERIFIED (CQ-15): the line struck once the key is collected is ours, as the other pieces are; no source shows it.
    if (status === KeyStatus.claimed) {
        return done(`I have duplicated a key, I need to get it from Leela.`);
    }
    return `Get a ${red('duplicate')} of the ${red('key')} that is ${red('imprisoning')} the ${red('prince')}.`;
};

/** The rescue kit's lines, each struck while the player carries the piece. */
const kitLines = (carrying: (itemKey: string) => boolean): string[] => [
    // No full stop: so on the video, where the skirt's line has one
    carrying(ROPE) ? done(`I have some rope with me`) : `Get some ${red('rope')} to tie up the Princes' ${red('kidnapper')}.`,
    carrying(PASTE)
        ? done(`I have some skin paste suitable for disguise with me.`)
        : `Get something to ${red('colour')} the ${red("Princes' skin")} as a ${red('disguise')}.`,
    carrying(PINK_SKIRT)
        ? done(`I have a skirt suitable for a disguise with me.`)
        : `Get a ${red('skirt')} similar to his ${red('kidnapper')} as ${red('disguise')}.`,
    carrying(BLONDE_WIG)
        ? done(`I have a wig suitable for disguise with me.`)
        : `Get a ${red('Wig')} to ${red('help disguise')} the ${red('prince')}.`,
];

/**
 * The journal while Osman's instructions are followed. An undated screenshot ("The Rescue Of Prince Ali", Indio3's
 * quest-journals qpar_01) has it in plain blue under another title: its scroll says "Close Window", so it is older than
 * the 435 cache, and by February 2007 the title and the breaks were already these.
 */
export const gatheringJournal = (status: KeyStatusValue, carrying: (itemKey: string) => boolean): string =>
    journal(
        hassan,
        osman,
        `${red('Prince Ali')} has been ${red('kidnapped')} but luckily the spy ${red('Leela')} has\nfound he is being held near ${red('draynor village')}. I will need to\n${red('disguise')} the ${red('Prince')} and ${red('tie')} up his ${red('captor')} to ${red('free')} him from\ntheir ${red('clutches')}.`,
        `To do this I should:-`,
        `Talk to ${red('Leela')} near ${red('Draynor Village')} for advice.`,
        keyLine(status),
        ...kitLines(carrying),
    );

export const PRINCE_ALI_RESCUE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(`I can start this quest by speaking to ${red('Hassan')} at the palace\nin ${red('Al-Kharid.')}`),
    [Stage.started]: journal(hassan, `I should go and speak to ${red('Osman')} for details on the quest.`),
    [Stage.spokenOsman]: (player: Player) => gatheringJournal(keyStatusOf(player), item => player.inventory.has(item)),
    [Stage.prepFinished]: journal(
        hassan,
        osman,
        `Do something to prevent ${red('Joe the Guard')} seeing the\nescape.`,
        `Use ${potionToWig} and ${red('Cell\nKey')} to free ${fromHisCell}`,
    ),
    [Stage.guardDrunk]: journal(
        hassan,
        osman,
        kidnappedDone,
        guardDrunk,
        `With the guard out of the way, all I have to do now is use\n${potionToWig} and ${red('Cell Key')} to\nfree ${fromHisCell}`,
    ),
    [Stage.tiedKeli]: journal(
        hassan,
        osman,
        kidnappedDone,
        guardDrunk,
        keliTied,
        `I need to ${red('unlock the cell door')} and then give the Prince the\n${red('Pink Skirt')}, the ${red('Skin Paste')} and the ${red('Blonde Wig')} so that they\ncan safely ${red('escape')} disguised as ${red('Lady Keli.')}`,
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
            `Hassan the chancellor rewarded me for all of my help.\nI am now a friend of Al-Kharid and may pass through the\ngate leading between Lumbridge and Al-Kharid for free.`,
        ),
        QUEST_COMPLETE,
    ),
};
