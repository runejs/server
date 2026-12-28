import { gameId } from '@engine/config/item-keys';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { FEATHERS_NEEDED } from './bedabin';
import { PINEAPPLE, Stage, carries } from './stages';

/**
 * Lost City 377's desertrescue_journal.rs2, the misprints with it ("salve", "whenn", "I've managed to into").
 *
 * UNVERIFIED (MF-201 s): that it was so in 2006, and the remake left it alone. A picture of the journal would settle it.
 */
const NEEDS: [level: number, skill: SkillName, name: string][] = [
    [10, 'fletching', 'Fletching'],
    [20, 'smithing', 'Smithing'],
];
const notStarted = (player: Player): string => {
    const has = ([level, skill]: (typeof NEEDS)[number]): boolean => player.skills.getLevel(skill, true) >= level;
    return journal(
        `I can start this quest by speaking to ${red('Irena')} after I have\ngone through the ${red('Shantay Pass, South of Al-Kharid.')}`,
        'To complete this quest I need:-',
        ...NEEDS.map(need => (has(need) ? done : red)(`Level ${need[0]} ${need[2]}.`)),
        ...(NEEDS.every(has) ? [`I have all the ${red('requirements')} to begin and complete this\n${red('quest')}.`] : []),
    );
};

const DISTRAUGHT = done('Irena was distraught that her daughter Ana had vanished\nsomewhere in the desert, and I agreed to help find her.');
/** What is behind one, and from which stage on. */
const BEHIND: [from: number, told: string][] = [
    [Stage.approachedCaptain, `I found some suspicious guards in the desert, who I think\nmay know something about Ana's disappearance.`],
    [Stage.killedCaptain, `I've killed the Mercenary Captain, I found a metal key on his\nbody.`],
    [Stage.inCamp, 'The key I took from the mercenary captain allowed me to\ngain access to the desert mining camp.'],
    [
        Stage.spokeToSlave,
        `I've found a slave who says he's going to escape. I've made\na deal with the salve. If I can crack the locks on his\nchains, he'll trade me his slaves clothes for the desert\nrobes. Hopefully, whenn I'm dressed in slaves clothes I'll\nbe able to get deeper in to the mining cave system.`,
    ],
    [Stage.freedSlave, 'I managed to pick the locks on the slaves chains. He\nseemed quite pleased.'],
    [Stage.hasClothes, `I've managed to swap the desert robes for slave robes.`],
    [Stage.inMine, `I've managed to into the underground mine area and the\nguards haven't stopped me yet.`],
    [Stage.wantsPineapple, 'I tried to enter the mines but my way was blocked by a\nguard. I was sure I had to get deeper into the mines.'],
    [Stage.hasPlans, 'I managed to distract captain Siad and have stolen the\nplans.'],
    [
        Stage.gavePineapple,
        'After helping the Bedabin people get a new weapon, they\ngave me a pineapple which I used to bribe the mine guard\ninto allowing me further access into the mines.',
    ],
    [
        Stage.caughtAna,
        'I found Ana working as a slave in the mine. Luckily I had a\ncunning plan to get her out, and stuck her in a barrel.',
    ],
    [
        Stage.savedAna,
        'I managed to smuggle her out from under the noses of the\nmine guards, secure her in a barrel, and take a cart ride to\nfreedom outside the mining camp.',
    ],
];

const TENTI = red(`'Tenti' pineapple`);
const GUARD_WANTS = `I need to get the mine guard a ${TENTI} somehow.`;
const FOR_PLANS = `${GUARD_WANTS}\n${red('Al Shabim')} will give me a ${TENTI} if I can steal the\n${red('plans')} for a ${red('new secret weapon')} for him`;
const FOR_WEAPON = `${GUARD_WANTS}\n${red('Al Shabim')} will give me a ${TENTI} if I make him a\n${red('prototype')} of the ${red('new secret throwing weapon.')}`;
const needsThings = (player: Player): string => {
    const things: [name: string, has: boolean][] = [
        ['Hammer', carries(player, 'rs:hammer')],
        ['Feathers', player.inventory.amount(gameId('rs:feather')) >= FEATHERS_NEEDED],
        ['Bronze bar', carries(player, 'rs:bronze_bar')],
    ];
    return journal(
        FOR_WEAPON,
        things.every(([, has]) => has)
            ? done('I have all theitems I need to make the weapon.')
            : 'To make the weapon, I will need the following:-',
        ...things.map(([name, has]) => (has ? done : red)(name)),
    );
};
const FIND_HER = `I am sure ${red('Ana')} is down here somewhere...\nI should find her.`;
const GET_HER_OUT = `I need to get ${red('Ana')} (and her barrel) out of this mine camp!`;
const REWARD = `I should talk to ${red('Irena')} at the ${red('shantay pass')} for my ${red('reward.')}`;

/** What is ahead, by the stage. */
const AHEAD: Record<number, string | ((player: Player) => string)> = {
    [Stage.started]: `I need to head into ${red('the desert')} and search for ${red('Ana')}`,
    [Stage.approachedCaptain]: `I have a feeling ${red('Ana')} must be around here somewhere...`,
    [Stage.killedCaptain]: `I believe that ${red('Ana')} may be inside a desert ${red('mining camp')}. I\nshould try to find a way inside.`,
    [Stage.inCamp]: `I should look around this desert ${red('mining camp')} and see if I\ncan find ${red('Ana')}. She could be anywhere.`,
    [Stage.spokeToSlave]: `I should try to undo the ${red('locks')} on the ${red('slave')} in ${red('east')} end of\nthe desert ${red('mining camp')}.`,
    [Stage.freedSlave]: `I need to trade my ${red('desert robes')} for the ${red('used slaves\nclothes')}. These will help me to move around clandestinely in\nthe underground mine area.`,
    [Stage.hasClothes]: `I think I should head into the ${red('mine')} and look for ${red('Ana.')}`,
    [Stage.inMine]: `I think I should head deeper into the ${red('mine')} and look for ${red('Ana.')}`,
    [Stage.wantsPineapple]: GUARD_WANTS,
    [Stage.hasBedabinKey]: FOR_PLANS,
    [Stage.hasPlans]: FOR_PLANS,
    [Stage.mayUseAnvil]: needsThings,
    [Stage.madeTip]: `${FOR_WEAPON}\nI've made the prototype dart tip, I should now add\nfeathers to it.`,
    [Stage.madeDart]: `${FOR_WEAPON}\nI've made a ${red('prototype dart')} , I should now take it to\n${red('Al Shabim')}.`,
    [Stage.learnedDarts]: player =>
        journal(
            GUARD_WANTS,
            '',
            carries(player, PINEAPPLE)
                ? `Now I have a ${red('pineapple')}, I should take it to the ${red('guard')}.`
                : `${red('Al Shabim')} gave me a ${red('Tenti pineapple')}, but I seem to have\n${red('misplaced it')}, perhaps I should get ${red('another one')}?`,
        ),
    [Stage.gavePineapple]: FIND_HER,
    [Stage.rodeCart]: `I have to find some way of getting ${red('Ana')} out of here...`,
    [Stage.caughtAna]: GET_HER_OUT,
    [Stage.anaInCart]: GET_HER_OUT,
    [Stage.anaAcross]: GET_HER_OUT,
    [Stage.anaOnLift]: GET_HER_OUT,
    [Stage.anaUp]: GET_HER_OUT,
    [Stage.anaFromWinch]: GET_HER_OUT,
    [Stage.anaOnWagon]: GET_HER_OUT,
    [Stage.escaped]: GET_HER_OUT,
    [Stage.savedAna]: REWARD,
    [Stage.firstSkill]: REWARD,
};

const behind = (stage: number): string[] => [
    DISTRAUGHT,
    ...BEHIND.filter(([from]) => stage >= from).flatMap(([, told]) => ['', done(told)]),
];
const page = (stage: number) => (player: Player) => {
    const ahead = AHEAD[stage];
    return journal(...behind(stage), typeof ahead === 'string' ? ahead : ahead(player));
};

export const TOURIST_TRAP_JOURNAL: QuestJournalHandler = {
    0: notStarted,
    ...Object.fromEntries(Object.keys(AHEAD).map(stage => [stage, page(Number(stage))])),
    complete: journal(
        ...behind(Stage.savedAna),
        '',
        done('I returned Ana to her mother Irena, who was so grateful\nfor all of my help that she rewarded me with some training.'),
        '',
        QUEST_COMPLETE,
    ),
};
