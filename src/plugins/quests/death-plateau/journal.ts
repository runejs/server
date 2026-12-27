import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { SPIKED_BOOTS, Stage, WayUp, carries, stageOf, wayUpOf } from './stages';
import { FISH, LOAVES } from './tenzing';

/**
 * The journal: two passages of it stand in quotation marks in tip.it's guide of 10 May 2006 (the guard at the inn, the ale and the dice; Dunstan's
 * son and the boots), and 2009scape has them as they are there. The rest is Lost City 377's death_journal.rs2.
 *
 * UNVERIFIED (CB-106): every other line, and where the lines break. A picture of each page would settle it.
 */
const combination = (stage: number): string => {
    const lines = [
        stage >= Stage.askedHarold
            ? done("The equipment room guard is staying at the local inn, the\nToad and Chicken. The guard wouldn't talk to me!")
            : `${red('Eohric')} said that the ${red('equipment room guard')} is staying at the\nlocal inn, the ${red('Toad and Chicken')}`,
    ];
    if (stage === Stage.knowsHisWeakness) {
        lines.push(`${red('Eohric')} says to buy the ${red('guard')} a ${red('drink')}`);
    }
    if (stage >= Stage.boughtHimAle) {
        lines.push(done('I bought the guard a drink and he seemed more helpful.'));
    }
    if (stage >= Stage.hasIou) {
        lines.push(done('I gambled with the guard until he ran out of money. He\nwrote out an IOU.'));
    }
    if (stage >= Stage.hasCombination) {
        lines.push(done('It turned out the IOU was written on the back of the\ncombination!'));
    }
    if (stage >= Stage.unlockedDoor) {
        lines.push(done('I put the stone balls in the right places on the stone\nmechanism and unlocked the door.'));
    }
    return lines.join('\n');
};

const SON_SIGNED_UP = 'I have given Dunstan the certificate to prove that his son\nhas been signed up for the Imperial Guard.';
const SPIKES_MADE = `${SON_SIGNED_UP} Dunstan\nmade me the Spiked boots.`;
const GAVE_SUPPLIES = "I found the sherpa's house. I gave Tenzing the ten loaves\nof bread, ten cooked trout and the Spiked boots.";

const wants = (player: Player): string => {
    const has = (is: boolean, line: string): string => (is ? done(line) : red(line));
    return [
        `${done("I found the sherpa's house.")}`,
        '',
        `${red('Tenzing')} will show me a ${red('secret way')} up Death Plateau if I get\nhim some items:`,
        has(carries(player, 'rs:bread', LOAVES), 'Ten loaves of bread.'),
        has(carries(player, 'rs:trout', FISH), 'Ten cooked trout.'),
        has(carries(player, SPIKED_BOOTS), 'Spiked boots.'),
        '',
    ].join('\n');
};

const TAKE_BOOTS = `${red('Tenzing')} gave me his ${red('climbing boots')}, I need to take them to\n${red('Dunstan')} in ${red('Burthorpe')} for the ${red('spikes')}`;

const wayUp = (player: Player): string[] => {
    const at = wayUpOf(player);
    if (at === WayUp.unknown) {
        return [];
    }
    if (at === WayUp.heardOfSherpa) {
        return [
            '',
            `${red('Saba')} says that there is a ${red('sherpa')} living ${red('nearby')} that may\nknow another way up Death Plateau.`,
        ];
    }
    if (at >= WayUp.gaveSupplies) {
        const map =
            at === WayUp.walked
                ? done(
                      `${GAVE_SUPPLIES} Tenzing\nhas given me a map of the secret way. I checked the secret way\nand it is safe for the Imperial Guard to use.`,
                  )
                : at === WayUp.hasMap
                  ? `${done(`${GAVE_SUPPLIES} Tenzing\nhas given me a map of the secret way.`)}\nI need to ${red('check')} that the ${red('secret way')} is ${red('safe')} for the ${red('Imperial\nGuard')} to use.`
                  : done(GAVE_SUPPLIES);
        return ['', map, '', done(SPIKES_MADE)];
    }
    if (carries(player, SPIKED_BOOTS)) {
        return ['', wants(player), done(SPIKES_MADE)];
    }
    if (at === WayUp.gaveCertificate) {
        return ['', wants(player), TAKE_BOOTS, '', done(SON_SIGNED_UP), `I will need an ${red('Iron bar')} for the boots`];
    }
    return [
        '',
        wants(player),
        TAKE_BOOTS,
        ...(at >= WayUp.metDunstan
            ? [
                  '',
                  `${red('Dunstan')} will help me if I get his ${red('son signed up')} for the ${red('Imperial\nGuard')}. I will need an ${red('Iron bar')} for the boots`,
              ]
            : []),
        ...(at === WayUp.hasCertificate
            ? [
                  '',
                  `${red('Denulth')} gave me a ${red('certificate')} to prove that Dunstan's son\nhas been signed up for the Imperial Guard.`,
              ]
            : []),
    ];
};

const underWay = (player: Player): string => {
    const stage = stageOf(player);
    const [walked, unlocked] = [wayUpOf(player) === WayUp.walked, stage >= Stage.unlockedDoor];
    return journal(
        walked
            ? done('I have found another way up Death Plateau for Denulth.')
            : `I have offered to help ${red('Denulth')} by finding ${red('another way')} up\n${red('Death Plateau.')}`,
        unlocked
            ? done('I have found the combination to the equipment room and\nunlocked the door.')
            : `I also need to find the ${red('combination')} to the\n${red('equipment room')} and ${red('unlock')} the door.`,
        ...(stage >= Stage.askedEohric ? ['', combination(stage)] : []),
        ...wayUp(player),
        ...(walked && unlocked ? ['', `I should go and tell ${red('Denulth')} I've completed my mission.`] : []),
    );
};

export const DEATH_PLATEAU_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: `I can start this quest by speaking to ${red('Denulth')} who is in his\ntent at the ${red('Imperial Guard camp')} in ${red('Burthorpe')}`,
    ...Object.fromEntries(
        Object.values(Stage)
            .filter(stage => stage !== Stage.notStarted)
            .map(stage => [stage, underWay]),
    ),
    complete: journal(
        done(
            'I offered to help Denulth by finding another way up Death\nPlateau. I also needed to find the combination to the\nequipment room and unlock the door.',
        ),
        '',
        combination(Stage.unlockedDoor),
        '',
        done(
            `${GAVE_SUPPLIES} Tenzing\nhas given me a map of the secret way. I checked the\nsecret way and it is safe for the Imperial Guard to use.`,
        ),
        '',
        done(SPIKES_MADE),
        '',
        done(
            "I gave Denulth the secret way map and the combination.\nDenulth gave me some Steel claws and trained me in attack.\nI'm now an honorary member of the Imperial Guard!",
        ),
        '',
        QUEST_COMPLETE,
    ),
};
