import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Item, Stage, carries, hasBeaten, notesOf, stageOf, wearsBeads } from './stages';

/**
 * Lost City 377's zombiequeen_journal.rs2, lines said twice over included: it has them so from Old School ("matches OSRS behavior", its note).
 *
 * UNVERIFIED (CB-129): the words and how the lines break; neither transcript has the page. A film of it would settle it.
 */
const SPOKE = done(
    `I spoke to Mosol Rei in South Karamja, and have agreed to\nhelp his village. He gave me a 'Wampum belt'. I took the\nbelt to Trufitus in Tai Bwo Wannai.\nAfter speaking to Trufitus I found that there is a legend\nabout a place called Ah Za Rhoon that may contain the key\nto defeating Rashiliyia and the zombies invading Shilo Village.`,
);
const SEEKS = done(`I need to find the location of 'Ah Za Rhoon'.`);
const FOUND_MOUND = done(
    `I've found a mound of earth in the jungle which seems\ncurious. I've used a spade to excavate the mound of earth.`,
);
const FOUND_FISSURE = done(
    `After using the spade on the mound of earth I hit granite\nand discovered a dark fissure. I illuminated the fissure\nand saw it was a long way down.`,
);
const ROPED = done(`I attached a rope to the start of the fissure.`);
const CLIMBED_DOWN = done(`I climbed down the rope into some sort of underground cavern\nsystem, I need to identify this place.`);
const FOUND_TOMB = done(
    `I'm pretty sure that the cavern accessed by the fissure is\nthe destroyed temple of Ah Za Rhoon. While in Ah Za\nRhoon I found a scroll which gave details of Bervirius and\nwhere he was buried. I found his tomb on Cairn isle.`,
);
const CHECK_PLACE = `I should check this place out for possible clues about\n${red('Rashiliyia')} and her final ${red('resting place')}.`;
const SEARCHED_DOLMEN = done(
    `I searched the dolmen in Bervirius tomb and found a crystal,\nsome notes and a bone sword pommel. These items may help\nme to locate Rashiliyia's Tomb.`,
);
const LOOK_FOR_HER = `I need to look for ${red(`Rashiliyia's`)} final ${red('resting place')} perhaps\nthen I can find a way to stop her reign of terror.`;
const FOUND_DOOR = done(
    `I've found a door in the jungle to the North of Ah Za Rhoon\nwhich I cannot get past. The lock is made out of bone!`,
);
const NEEDS_KEY = `If this is ${red(`Rashiliyia's`)} final resting place I'll probably need to\nfind a suitable ${red('key')} to get in.`;
const MADE_KEY = done(
    `I've found a door in the jungle to the North of Ah Za Rhoon\nwhich I cannot get past. The lock is made out of bone! I\nmade a bone key from the bone shard that Zadimus gave\nme and I managed to get past the door.`,
);
const SEARCH_IT = `If this is ${red(`Rashiliyia's`)} final resting place I'd better search it\nthoroughly and see if I can find her ${red('remains')}.`;
const MADE_NECKLACE = done(`I've made a necklace which I've named 'Beads of the dead',\nhopefully these will protect me from Rashiliyia.`);
const OPENED_TOMB = done(
    `I found a door with skeletal carvings, some places in the door\nhad recesses. I've placed three bones in each of the\nrecesses this seemed to unlock the door.`,
);
const NEEDS_REMAINS = `I need to find ${red(`Rashiliya's remains`)} so that I can put her\n${red('spirit')} to rest.`;

const ZOMBIE = `When I investigated the Dolmen in Rashiliya's Tomb room a\nZombie Nazastarool attacked me`;
const SKELETON = `${ZOMBIE} which I slayed. A skeletal\nNazastarool appeared after this but I managed to slay this\nguardian too.`;

const ofTheTemple = (player: Player): string[] => {
    const { readPlaque, readTattered, readCrumpled } = notesOf(player);
    return [
        `The ${red('cavern system')} I found might be ${red('Ah Za Rhoon')}, if I could\n${red('identify')} the ${red('cavern')} it would help a lot.`,
        ...(readPlaque
            ? [done(`Trufitus identified the plaque as coming from Ah Za Rhoon.\nThe plaque also mentioned something about Zadimus.`)]
            : carries(player, Item.plaque)
              ? [
                    `I've found a ${red('plaque')} which might be worth ${red('researching')}.\nPerhaps ${red('Trufitus')} can give me a hand with this?`,
                ]
              : []),
        ...(readTattered
            ? [done(`I've read the tattered scroll, it gives details about Bervirius\nwho was Rashiliyia's son.`)]
            : carries(player, Item.tattered)
              ? [
                    `I've found a ${red('tattered scroll')} behind a hidden bookcase this\nmay help me to uncover some history of ${red('Rashiliyia')}.`,
                ]
              : []),
        ...(readCrumpled
            ? [done(`I read the crumpled scroll, it said that Rashiliyia attacked\npeople, it also said something about a ward.`)]
            : carries(player, Item.crumpled)
              ? [`I've found a ${red('crumbled scroll')} in a sack, this might help me to\nuncover some history of ${red('Rashiliyia')}.`]
              : []),
        ...(carries(player, Item.shard)
            ? [done(`I buried Zadimus' remains and got a bone shard.`)]
            : carries(player, Item.zadimus)
              ? [`I've discovered the grisly ${red('remains')} of some poor soul.`]
              : []),
    ];
};

const untilTheTemple = (stage: number): string[] => {
    if (stage <= Stage.foundMound) {
        return [SPOKE, '', `I need to find the location of '${red('Ah Za Rhoon')}'.`];
    }
    if (stage === Stage.searchedMound) {
        return [SPOKE, SEEKS, `I've found a ${red('mound of earth')} in the jungle which seems\ncurious.`];
    }
    const found = [SPOKE, SEEKS, FOUND_MOUND];
    if (stage === Stage.dugMound) {
        return [...found, `After using the spade on the ${red('mound of earth')} I hit granite\nand discovered a dark ${red('fissure')}.`];
    }
    const lit = [...found, FOUND_FISSURE];
    if (stage === Stage.litMound) {
        return [...lit, `I need to find the entrance to ${red('Ah Za Rhoon')}, perhaps this\n${red('fissure')} could be the way in?`];
    }
    return [
        ...lit,
        ROPED,
        ...(stage === Stage.ropedMound
            ? [
                  `I need to find ${red('Ah Za Rhoon')}, perhaps this ${red('rope')} down this\n${red('fissure')} will give me some clues as to where it is.`,
              ]
            : [CLIMBED_DOWN]),
    ];
};

const inHerTomb = (player: Player, stage: number): string[] => {
    if (stage === Stage.unlockedHill) {
        return [
            SEARCH_IT,
            ...(carries(player, Item.beads) || wearsBeads(player)
                ? [
                      `I've made a ${red('necklace')} which I've named '${red('Beads of the dead')}',\nhopefully these will protect me from ${red('Rashiliyia')}`,
                  ]
                : []),
        ];
    }
    if (stage === Stage.enteredWithBeads) {
        const { bones = 0 } = notesOf(player);
        return [
            MADE_NECKLACE,
            ...(bones > 0
                ? [
                      done(`I've found a door with skeletal carvings in it, in some places\nthe door has recesses where bones should be.`),
                      bones === 1
                          ? `I've placed one ${red('bone')} in one of the ${red('recesses')}.\nThere are ${red('two recesses')} left.`
                          : `I've placed two ${red('bones')} in the door ${red('recesses')}.\nThere is ${red('one recess')} left.`,
                  ]
                : []),
            '',
            SEARCH_IT,
        ];
    }
    const opened = [MADE_NECKLACE, OPENED_TOMB];
    if (stage === Stage.unlockedTomb) {
        return [
            ...opened,
            ...(hasBeaten(player, 1) ? ['', done(`${ZOMBIE}. I managed to slay the\nNazastarool.`)] : []),
            ...(hasBeaten(player, 2) ? [done(SKELETON)] : []),
            ...(hasBeaten(player, 3)
                ? [done(`${SKELETON} The third and final guardian was a ghostly\nNazastarool and after an epic battle, I defeated it.`)]
                : []),
            NEEDS_REMAINS,
        ];
    }
    return [
        ...opened,
        done(SKELETON),
        done(`The third and final guardian was a ghostly Nazastarool and\nafter an epic battle, I defeated it.`),
        ...(carries(player, Item.remains)
            ? [
                  done(`I searched the dolmen in Rashiliyia's tomb and I found\nRashiliyia's remains.`),
                  `I have ${red(`Rashiliyia's remains`)}. I need to find a way to put\nher ${red('spirit')} to ${red('rest')}.`,
              ]
            : [NEEDS_REMAINS]),
    ];
};

const pageOf = (player: Player): string[] => {
    const stage = stageOf(player);
    const { copiedDolmen, foundLock } = notesOf(player);
    const before = untilTheTemple(stage);
    if (stage < Stage.inAhZaRhoon) {
        return before;
    }
    // As far as the dolmen's writing it is all of the temple, whatever else one has done
    if (!copiedDolmen) {
        return [...before, ...ofTheTemple(player)];
    }
    const found = [...before, '', FOUND_TOMB];
    if (stage < Stage.unlockedHill) {
        return foundLock
            ? [...found, CHECK_PLACE, FOUND_DOOR, NEEDS_KEY, SEARCHED_DOLMEN, '', LOOK_FOR_HER, FOUND_DOOR, '', NEEDS_KEY]
            : [...found, CHECK_PLACE, SEARCHED_DOLMEN, '', LOOK_FOR_HER];
    }
    return [...found, MADE_KEY, ...inHerTomb(player, stage)];
};

export const SHILO_VILLAGE_JOURNAL: QuestJournalHandler = {
    0: journal(
        `I can start this quest by speaking to ${red('Mosol Rei')} deep in the\nunexplored jungles of ${red('Southern Karamja')}.`,
        'To start this quest I need to complete the following:-',
        red('Jungle Potion'),
        `To complete this quest I'll need the following:-`,
        red('Level 20 Crafting'),
        red('Level 32 Agility'),
        `I also need to be able to defeat a ${red('level 86 Monster')}.`,
    ),
    ...Object.fromEntries(
        Object.values(Stage)
            .filter(stage => stage > Stage.notStarted)
            .map(stage => [stage, (player: Player) => journal(...pageOf(player))]),
    ),
    complete: journal(
        done(
            `I discovered Shilo Village was being overrun by zombies\nfrom Rashiliyia the 'Queen of the Dead'. To save Shilo\nvillage I need to stop Rashiliyia from completing her evil\nplans. I searched the dolmen in Rashiliyia's tomb and I\nfound Rashiliyia's remains.`,
        ),
        '',
        done(
            `I took the remains to the tomb of her son Bervirius so that\nthey could be together in the afterlife. This seemed to\nbreak the curse and free Rashiliyia and Shilo Village is no\nlonger under attack from Zombies.`,
        ),
        '',
        `I can now get access to all the features of ${red('Shilo Village')}.`,
        '',
        QUEST_COMPLETE,
    ),
};
