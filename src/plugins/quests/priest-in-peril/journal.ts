import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 377's priestperil_journal.rs2, each line broken where Jagex broke it: nine pages of it are on screenshots of 28 February
 * to 5 March 2013 (github.com/Indio3/quest-journals), the last of them "but I still have to do something about that vampire".
 *
 * UNVERIFIED (CQ-80): the pages from the blessed water on, which are Lost City's alone. A picture of one would settle it.
 */
const askedByRoald = [
    done('I spoke to King Roald who asked me to investigate why his'),
    done('friend Priest Drezel has stopped communicating with him.'),
];
const spokeThroughDoor = [
    done('I headed to the temple where Drezel lives, but it was all'),
    done('locked shut. I spoke through the locked door to Drezel.'),
];
const killedDog = [
    done('He told me that there was an annoying dog below the'),
    done('temple, and asked me to kill it, which I did easily.'),
];
const notDrezel = [
    done('When I told Roald what I had done, he was furious. The'),
    done("person who told me to kill the dog wasn't Drezel at all!"),
];
const foundDrezel = [
    done('I returned to the temple and found the real Drezel locked'),
    done('in a makeshift cell upstairs, guarded by a vampire.'),
];
const freedDrezel = [
    done('I used a key from the monument to open the cell door and'),
    done('used Holy Water to trap the vampire in his coffin.'),
];
const salveSpoilt = [
    done('I followed Drezel downstairs only to find that the Salve'),
    done('had been contaminated and now needed purifying.'),
];
const dogDead = [...askedByRoald, ...spokeThroughDoor, ...killedDog];
const inTheCell = [...dogDead, ...notDrezel, ...foundDrezel];

export const PRIEST_IN_PERIL_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('King Roald')} in ${red('Varrock')}`,
        red('Palace'),
        '',
        `I must be able to defeat a ${red('level 30 enemy')}`,
    ),
    [Stage.started]: journal(
        ...askedByRoald,
        '',
        `${red('Drezel')} lives in a ${red('temple')} to the ${red('east')} of Varrock Palace. I`,
        `should head there and ${red('investigate')} what's happened to him`,
    ),
    [Stage.agreedToKillDog]: journal(
        ...askedByRoald,
        ...spokeThroughDoor,
        `He told me that there was an annoying ${red('dog')} below the`,
        `temple, and has asked me to ${red('kill it')} for him`,
    ),
    [Stage.killedDog]: journal(
        ...dogDead,
        '',
        `I should tell ${red('King Roald')} everything's fine with ${red('Drezel')} now I`,
        `have killed that ${red('dog')} for him, and claim my ${red('reward')}`,
    ),
    [Stage.returnToDrezel]: journal(
        ...dogDead,
        ...notDrezel,
        '',
        `I must return to the ${red('temple')} and find out what happened to`,
        `the real ${red('Drezel')}, or the King will have me executed!`,
    ),
    [Stage.findKey]: journal(...inTheCell, '', `I need to find the ${red('key')} to his cell and free him!`),
    [Stage.unlockedCell]: journal(
        ...inTheCell,
        done('I used a key from the monument to open the cell door'),
        `but I still have to do something about that ${red('vampire')}`,
    ),
    [Stage.pouredWater]: journal(...inTheCell, ...freedDrezel, `I should speak to ${red('Drezel')} again`),
    [Stage.meetBelow]: journal(
        ...inTheCell,
        ...freedDrezel,
        `I should head downstairs to the ${red('monument')} like ${red('Drezel')}`,
        `asked me to, and assess what ${red('damage')} has been done`,
    ),
    [Stage.bringEssence]: journal(
        ...inTheCell,
        ...freedDrezel,
        ...salveSpoilt,
        `I need to bring Drezel ${red('fifty rune essences')} to undo the`,
        `damage done by the Zamorakians and ${red('purify the')}`,
        red('Salve'),
    ),
    complete: journal(
        ...inTheCell,
        ...freedDrezel,
        ...salveSpoilt,
        done('I brought Drezel fifty rune essences and the contaminants'),
        done('were dissolved from the Salve, and Drezel rewarded me'),
        done('for all of my help with an ancient holy weapon to fight'),
        done('with.'),
        '',
        QUEST_COMPLETE,
    ),
};
