import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import {
    BLACK_ARM_HALF,
    BlackArm,
    CERTIFICATE,
    type Gangs,
    PHOENIX_CROSSBOW,
    PHOENIX_HALF,
    Phoenix,
    REPORT,
    WEAPON_STORE_KEY,
    carried,
    gangsOf,
} from './stages';

/**
 * Lost City 377's blackarmgang_journal.rs2, line for line: a Phoenix section while the player is no Black Arm, a
 * Black Arm section while they are no Phoenix, each by its own stage and by what the player carries. Its @dre@ is red
 * here and its @str@ struck through; its lines, broken by hand to the 2006 journal's width, are joined into paragraphs
 * the journal wraps itself, and its blank lines are empty paragraphs.
 */

/** What the journal looks at in the inventory (377's inv_total(inv, …)). */
export interface Carried {
    report: number;
    certificates: number;
    phoenixHalf: number;
    blackArmHalf: number;
    crossbows: number;
    key: number;
}

const readAboutShield = done(`I read about a valuable shield stolen long ago by a gang of thieves with an outstanding reward upon it.`);
const baraekToldMe = done(
    `Baraek told me that the 'Phoenix Gang' have a hideout in the south-eastern part of Varrock, disguising themselves as the VTAM Corporation.`,
);
const stravenOffered = done(
    `I spoke to Straven in the Phoenix Gang Headquarters south east of the Blue Moon Inn. He offered to let me join the Gang in return for killing Jonny the Beard and recovering an Intelligence Report from him.`,
);
const joinedPhoenix = done(
    `I confronted and killed Jonny the Beard in the Blue Moon Inn and took an Intelligence Report from him. I gave this Report to Straven and he allowed me to join the Phoenix Gang.`,
);
const trampStart = done(`To start this quest, I spoke to the Tramp in Varrock. He gave me the location of the Black Arm Gang HQ.`);
const trampDirected = done(`He directed me to speak to Katrine in the Gang Headquarters.`);
const katrineOffered = done(
    `I spoke to Katrine in the Black Arm Gang Headquarters. She offered to let me join the gang in return for stealing two Phoenix Crossbows from the Phoenix Gang.`,
);
const joinedBlackArm = done(
    `With the help of a Fellow Adventurer, I was able to obtain two Phoenix Crossbows. I gave them to Katrine and she allowed me to join the Black Arm Gang.`,
);
const curatorDone = [
    done(
        `A Fellow Adventurer found the other Shield Half and we took both Shield Halves to the Curator at the Varrock Museum who confirmed they were genuine.`,
    ),
    done(`The Curator gave me and a Fellow Adventurer a Certificate each.`),
    done(`I took my Certificate to King Roald in Varrock Palace and he rewarded me for helping to return the Shield of Arrav.`),
];

/** The shield's part, once in a gang: by the certificates and halves carried, as 377 has it for either gang. */
const shieldLines = (headquarters: string, own: number, other: number, certificates: number): string | null => {
    const found = `I searched the ${red(headquarters)} and found`;
    if (certificates > 1) {
        return `${found} what seemed to be half of the ${red('Shield of Arrav')}. A ${red('Fellow Adventurer')} also found a ${red('Shield Half')} and gave it to me. I took them both to the ${red('Curator')} in ${red('Varrock Museum')} who confirmed they were genuine. The ${red('Curator')} gave me two ${red('Certificates')}. I should now give one to a ${red('Fellow Adventurer')} and take my ${red('Certificate')} to ${red('King Roald')} in ${red('Varrock Palace')} to collect my reward.`;
    }
    if (certificates === 1) {
        return `${found} what seemed to be half of the ${red('Shield of Arrav')}. A ${red('Fellow Adventurer')} also found a ${red('Shield Half')} and gave it to me. We took them both to the ${red('Curator')} in ${red('Varrock Museum')} who confirmed they were genuine. The ${red('Curator')} gave us a ${red('Certificate')} each. I should now take my ${red('Certificate')} to ${red('King Roald')} in ${red('Varrock Palace')} to collect my reward.`;
    }
    if (own > 0 && other > 0) {
        return `${found} what seems to be half of the ${red('Shield of Arrav')}. A ${red('Fellow Adventurer')} also found a ${red('Shield Half')} and gave it to me. I should take them both to the ${red('Curator')} in ${red('Varrock Museum')} to see if they're genuine.`;
    }
    if (own > 0) {
        return `${found} what seems to be half of the ${red('Shield of Arrav')}. I should see if a ${red('Fellow Adventurer')} can find the other ${red('Shield Half')} and take them both to the ${red('Curator')} in ${red('Varrock Museum')} to see if they're genuine.`;
    }
    return null;
};

const phoenixSection = (phoenix: number, has: Carried): string[] => {
    switch (phoenix) {
        case Phoenix.started:
            return [
                `${red('Reldo')} says there is a ${red('quest')} hidden in one of the books in his ${red('library somewhere. I should look for it and see.')}`,
            ];
        case Phoenix.readBook:
            return [
                readAboutShield,
                `I should ask ${red('Reldo')} in the ${red('Varrock palace library')} if he knows anything more about this.`,
            ];
        case Phoenix.spokenReldo:
            return [
                readAboutShield,
                `Reldo told me that the fur trader in ${red('Varrock')}, named ${red('Baraek')}, knows about the ${red('Phoenix Gang')}. I should speak to him next.`,
            ];
        case Phoenix.spokenBaraek:
            return [
                readAboutShield,
                `Baraek told me that the ${red("'Phoenix Gang'")} have a hideout in the ${red('south-eastern part of Varrock')}, disguising themselves as the ${red('VTAM Corporation')}. I should find them and join.`,
            ];
        case Phoenix.spokenStraven:
            return [
                readAboutShield,
                baraekToldMe,
                ...(has.report > 0
                    ? [
                          stravenOffered,
                          `I confronted and killed ${red('Jonny the Beard')} in the ${red('Blue Moon Inn')} and took an ${red('Intelligence Report')} from him. I should take this ${red('Report')} to ${red('Straven')}.`,
                      ]
                    : [
                          `I spoke to ${red('Straven')} in the ${red('Phoenix Gang Headquarters')} south east of the ${red('Blue Moon Inn')}. He offered to let me join the ${red('Gang')} in return for killing ${red('Jonny the Beard')} and recovering an ${red('Intelligence Report')} from him. I can find ${red('Jonny')} in the ${red('Blue Moon Inn')}.`,
                      ]),
            ];
        case Phoenix.joined: {
            const shield = shieldLines('Phoenix Gang Headquarters', has.phoenixHalf, has.blackArmHalf, has.certificates);
            return [
                readAboutShield,
                baraekToldMe,
                ...(shield
                    ? [stravenOffered, joinedPhoenix, shield]
                    : [
                          `I confronted and killed ${red('Jonny the Beard')} in the ${red('Blue Moon Inn')} and took an ${red('Intelligence Report')} from him. I gave this ${red('Report')} to ${red('Straven')} and he allowed me to join the ${red('Phoenix Gang')}. I can now search the ${red('Gang Headquarters')} for the ${red('Shield of Arrav')}.`,
                      ]),
            ];
        }
        case Phoenix.complete:
            return [
                readAboutShield,
                baraekToldMe,
                stravenOffered,
                joinedPhoenix,
                done(`I searched the Phoenix Gang Headquarters and found half of the Shield of Arrav.`),
                ...curatorDone,
                '',
            ];
        default:
            return [];
    }
};

const blackArmSection = (blackArm: number, phoenix: number, has: Carried): string[] => {
    // A player who began with Reldo hears of the tramp as an afterthought, after a blank line
    const alsoTramp = phoenix >= Phoenix.started;
    switch (blackArm) {
        case BlackArm.started:
            return alsoTramp
                ? [
                      '',
                      done(`I also spoke to the Tramp in Varrock.`),
                      `According to him there is a criminal organisation known as the '${red('Black Arm Gang')}' down an alley near to him. I should speak to their ${red('leader, Katrine')}, about joining.`,
                  ]
                : [trampStart, `He directed me to speak to ${red('Katrine')} in the ${red('gang HQ')}.`];
        case BlackArm.spokenKatrine: {
            let help = `I should seek help by asking a ${red('Fellow Adventurer')} to infiltrate the Phoenix Gang.`;
            if (has.crossbows > 1) {
                help = `With the help of a ${red('Fellow Adventurer')}, I was able to obtain these ${red('Crossbows')}. I should now return them to ${red('Katrine')}.`;
            } else if (has.key > 0) {
                help = `With the help of a ${red('Fellow Adventurer')}, I was able to obtain a ${red('Key')} to the ${red("Phoenix Gang's Weapon Stash")} south east of the ${red('Blue Moon Inn')}. I should now be able to steal the ${red('Crossbows')}`;
            }
            return [
                ...(alsoTramp
                    ? [
                          '',
                          done(`I also spoke to the Tramp in Varrock.`),
                          done(
                              `According to him there is a criminal organisation known as the 'Black Arm Gang' down an alley near to him. I should speak to their leader, Katrine, about joining.`,
                          ),
                      ]
                    : [trampStart, trampDirected]),
                `I spoke to ${red('Katrine')} in the ${red('Black Arm Gang Headquarters.')} She offered to let me join the gang in return for stealing two ${red('Phoenix Crossbows')} from the ${red('Phoenix Gang.')}`,
                help,
            ];
        }
        case BlackArm.joined: {
            const shield = shieldLines('Black Arm Gang Headquarters', has.blackArmHalf, has.phoenixHalf, has.certificates);
            return [
                trampStart,
                trampDirected,
                katrineOffered,
                shield
                    ? joinedBlackArm
                    : `With the help of a ${red('Fellow Adventurer')}, I was able to obtain two ${red('Phoenix Crossbows')}. I gave them to ${red('Katrine')} and she allowed me to join the ${red('Black Arm Gang')}. I can now search the ${red('Gang Headquarters')} for the ${red('Shield of Arrav')}.`,
                ...(shield ? [shield] : []),
            ];
        }
        case BlackArm.complete:
            return [
                trampStart,
                trampDirected,
                katrineOffered,
                joinedBlackArm,
                done(`I searched the Black Arm Gang Headquarters and found half of the Shield of Arrav.`),
                ...curatorDone,
                '',
            ];
        default:
            return [];
    }
};

/** The whole journal for the two stages and what the player carries. */
export const arravJournal = ({ phoenix, blackArm }: Gangs, has: Carried): string => {
    const paragraphs: string[] = [];
    if (phoenix === Phoenix.notStarted && blackArm === BlackArm.notStarted) {
        paragraphs.push(
            `I can start this quest by speaking to ${red('Reldo')} in ${red("Varrock's Palace Library")}, or by speaking to the ${red('Tramp')} near the ${red('Blue Moon Inn')} in ${red('Varrock')}.`,
            `I will need the help of a ${red('Fellow Adventurer')} and some combat experience may be an advantage.`,
        );
    }
    if (blackArm < BlackArm.joined) {
        paragraphs.push(...phoenixSection(phoenix, has));
    }
    if (phoenix < Phoenix.joined) {
        paragraphs.push(...blackArmSection(blackArm, phoenix, has));
    }
    if (phoenix === Phoenix.complete || blackArm === BlackArm.complete) {
        paragraphs.push(QUEST_COMPLETE);
    }
    return journal(...paragraphs);
};

export const carriedBy = (player: Player): Carried => ({
    report: carried(player, REPORT),
    certificates: carried(player, CERTIFICATE),
    phoenixHalf: carried(player, PHOENIX_HALF),
    blackArmHalf: carried(player, BLACK_ARM_HALF),
    crossbows: carried(player, PHOENIX_CROSSBOW),
    key: carried(player, WEAPON_STORE_KEY),
});

const journalOf = (player: Player): string => arravJournal(gangsOf(player), carriedBy(player));

/** One entry for every stage under way (journalEntryFor takes the nearest stage below), one for each completion. */
export const SHIELD_OF_ARRAV_JOURNAL: QuestJournalHandler = {
    0: journalOf,
    1: journalOf,
    complete: journalOf,
};
