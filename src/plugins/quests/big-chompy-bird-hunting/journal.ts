import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage, stageOf } from './stages';
import { BOW, RAW } from './words';

/**
 * Lost City 377's chompybird_journal.rs2, which has it from early Old School and leaves its slips as they are ("Rants", "seasoning").
 *
 * UNVERIFIED (MT-90): every page: none of 2006 is known. A picture of each would settle it.
 */
const NEEDS = [
    ['fletching', 5, 'Fletching'],
    ['cooking', 30, 'Cooking'],
    ['ranged', 30, 'Ranging'],
] as const;
const notBegun = (player: Player): string => {
    // By what was learnt, whatever a drink has taken of it: Lost City's stat_base
    const has = NEEDS.map(([skill, level]) => player.skills[skill].levelForExp >= level);
    return journal(
        `I can start this quest by speaking to the ogre ${red('Rantz')} who\nlives ${red('East')} of the ${red('Ogre City')}, ${red('North')} of the ${red('Swamp Pool')}.`,
        'To complete this quest I need:',
        ...NEEDS.map(([, level, called], nth) => (has[nth] ? done : red)(`Level ${level} ${called}`)),
        ...(has.every(Boolean) ? [`I have all the ${red('stats')} needed to complete this quest.`] : []),
    );
};

const MET = done(
    `I found an ogre named Rantz near a cave just East of\nthe Ogre City. When I spoke to him he seemed obsessed\nwith using things called 'stabbers' to hunt 'Chompy Birds'.`,
);
const GAVE_ARROWS = done(
    `It turned out that 'stabbers' are a kind of specially made\nogre arrow that are quite sturdily constructed. I brought\nRantz some so that he could catch 'chompy'.`,
);
const GAS = done(`Rantz told me 'fatsy toadies' grow fat on swamp gas...`);
const TOAD_SHOWN = done(
    `I managed to trap some 'fatsy toadies' by using some gas\nfilled ogre bellows. I took the 'fatsy toady' to Rantz.`,
);
const LAID = done('I dropped a fatsy toady on the spot Rantz showed me.');
const POOR_SHOT = `Rantz doesn't seem to be a very good shot... maybe I\nshould try to shoot a chompy for him?`;
const TAUGHT = done(`Rantz taught me how to use bloated swamp toads to lure\nChompy Birds and hunt them. I've killed a chompy bird!`);
const NO_CHANCE = `Rantz stands no chance of shooting a chompy bird - he'll\nstarve to death if I don't help him.`;
const IMPRESSED = done('I showed Rantz the chompy. He seemed quite impressed.');
const CHEEKY = done('That cheeky ogre Rantz has asked me to cook the chompy\nfor him and his kids, and they want it seasoning as well!');

/** What is behind one at a stage, and what is next; a paragraph each. */
const underWay = (player: Player): string => {
    const stage = stageOf(player);
    const paragraphs: string[] = [MET];
    const next = (at: number, text: string): number | false => stage === at && paragraphs.push(text);
    const since = (at: number, text: string): number | false => stage >= at && paragraphs.push(text);
    next(Stage.started, `I agreed to get ${red('Rants')} some ${red(`'stabbers'`)}`);
    since(Stage.gaveArrows, GAVE_ARROWS);
    next(Stage.gaveArrows, `Rantz says I need to get some '${red('fatsy toadies')}' to make the\n${red('chompy')} come.`);
    since(Stage.heardOfToads, GAS);
    if (stage === Stage.heardOfToads || stage === Stage.movedRock) {
        paragraphs.push(`I need to bring ${red('Rantz')} a '${red('fatsy toady')}' to catch ${red('chompy')}.`);
    }
    since(Stage.knowsClearing, TOAD_SHOWN);
    next(Stage.knowsClearing, `I should ${red('drop a toad')} in the spot ${red('Rantz')} showed to me`);
    since(Stage.laidToad, LAID);
    if (stage === Stage.laidToad || stage === Stage.birdHasEaten) {
        paragraphs.push(`I should see how ${red('Rantz')} catches a ${red('Chompy Bird.')}`);
    }
    if (stage > Stage.hasBow) {
        paragraphs.push(done(POOR_SHOT));
    } else if (stage >= Stage.rantzHasMissed) {
        if (player.inventory.has(BOW)) {
            paragraphs.push(done(POOR_SHOT), `${red('Rantz')} has lent me an ${red('Ogre bow')} so I can kill a ${red('chompy\nbird.')}`);
        } else {
            paragraphs.push(
                `${red('Rantz')} doesn't seem to be a very good shot... maybe I\nshould try to shoot a ${red('chompy')} for him?`,
            );
        }
    }
    since(Stage.hasShotOne, TAUGHT);
    if (stage === Stage.hasShotOne) {
        if (player.inventory.has(RAW)) {
            paragraphs.push(done(NO_CHANCE), `I should take this ${red('raw chompy')} to ${red('Rantz.')}`);
        } else {
            paragraphs.push(
                `${red('Rantz')} stands no chance of shooting a ${red('chompy bird')} - he'll\nstarve to death if I don't ${red('help him.')}`,
            );
        }
    }
    since(Stage.isToCook, IMPRESSED);
    next(
        Stage.isToCook,
        `That cheeky ogre ${red('Rantz')} has asked me to ${red('cook')} the ${red('chompy')}\nfor him and his kids, and they want it ${red('seasoning')} as well!`,
    );
    since(Stage.hasCooked, CHEEKY);
    next(
        Stage.hasCooked,
        `I've ${red('cooked')} the ${red('chompy')} for that cheeky ${red('ogre')} and his ${red('kids')},\nI'd better take it to them before they ${red('starve')}!`,
    );
    return paragraphs.join('\n\n');
};

export const CHOMPY_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: notBegun,
    ...Object.fromEntries(
        Object.values(Stage)
            .filter(stage => stage !== Stage.notStarted)
            .map(stage => [stage, underWay]),
    ),
    complete: journal(
        done(
            `Once I had Rantz's bow, it was easy to hunt chompy birds\nusing the nearby swamp toads. I cooked and seasoned a\nChompy Bird for Rantz and his family.`,
        ),
        '',
        done('In return for this I got some experience in :\nFletching, cooking and ranged. Plus I kept an ogre bow.'),
        '',
        QUEST_COMPLETE,
    ),
};
