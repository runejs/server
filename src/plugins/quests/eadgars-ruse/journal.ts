import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { CHICKENS, GRAIN, Item, Stage, notesOf, stageOf } from './stages';

/**
 * Lost City 289's eadgar_journal.rs2, of a film of 2014 and her writers' own play. Nine of its lines tip.it quotes on 29 July 2006 (quest guide
 * 77), in the same words; where it writes the troll cook small, or the Prison large, it is taken.
 *
 * UNVERIFIED (CB-115): the rest, and how the lines break. A picture of each page of 2006 would settle it.
 */
const stillToBring = (player: Player): string[] => {
    const { gaveLogs, gaveRobe, chickens = 0, grain = 0 } = notesOf(player);
    const [chickensLeft, grainLeft] = [CHICKENS - chickens, GRAIN - grain];
    return [
        ...(gaveLogs ? [] : ['Logs']),
        ...(chickensLeft > 0 ? [`${chickensLeft} raw ${chickensLeft > 1 ? 'chickens' : 'chicken'}`] : []),
        ...(grainLeft > 0 ? [`${grainLeft} ${grainLeft > 1 ? 'sheaves of grains' : 'sheaf of grain'}`] : []),
        ...(gaveRobe ? [] : ['Some Dirty Clothes']),
    ].map(red);
};

const beforeThePlan = (stage: number): string[] => {
    const lines = [done('Sanfew asked me to find him some Goutweed.')];
    if (stage === Stage.started) {
        return [...lines, '', `I need to find out where to get ${red('Goutweed - Mad Eadgar')} may\nbe able to help.`];
    }
    if (stage === Stage.metEadgar) {
        return [...lines, '', `I need to find out where to get ${red('Goutweed - ')}I should ask the\n${red('Troll Cook.')}`];
    }
    lines.push(done('The Troll Cook will tell me how to find goutweed if I bring him\na tasty human.'));
    if (stage < Stage.needsParrot) {
        return [...lines, '', `I need to get ${red('a tasty human')} for the ${red('Troll Cook. Mad Eadgar')}\nmay be able to help.`];
    }
    return [...lines, done('Mad Eadgar has a plan.')];
};

const thePlan = (player: Player, stage: number): string[] => {
    const lines = ['', done('I got the parrot Eadgar wanted.')];
    if (stage === Stage.knowsThePlan) {
        return [...lines, '', `I need to ${red('hide the parrot')} somewhere it can hear what Trolls\nexpect humans to sound like.`];
    }
    lines.push(done('I hid the parrot under the rack in the Troll Prison.'));
    if (stage === Stage.hidParrot) {
        return [...lines, '', "I should go and find out the rest of Mad Eadgar's plan."];
    }
    if (stage === Stage.bringsThings) {
        return [
            ...lines,
            '',
            `Eadgar wants to make a ${red('fake human ')}to give the Troll Cook.\nI still need to bring him:`,
            ...stillToBring(player),
        ];
    }
    lines.push(done('Eadgar wants to make a fake human to give the troll cook. I\ngave Eadgar everything he needed.'));
    if (stage === Stage.needsPotion) {
        return [
            ...lines,
            player.inventory.has(Item.potion)
                ? `I made the Troll potion. I should go give it to ${red('Mad Eadgar')}`
                : `I need to make a troll truth potion by putting ${red('dried, ground')}\n${red('troll thistle ')}in a ${red('potion of ranarr weed')}`,
        ];
    }
    lines.push(done('I made the Troll potion and gave it to Mad Eadgar.'));
    if (stage === Stage.needsParrotBack) {
        return [...lines, '', `I need to fetch the parrot back from the ${red('prison rack')}`];
    }
    return stage === Stage.hasParrotBack
        ? [...lines, `${done('I fetched the parrot back from the Troll prison rack')}.`, 'I should go tell Eadgar.']
        : [...lines, done('I fetched the parrot back from the Troll prison rack and\ngave it to Eadgar.')];
};

const theStoreroom = (player: Player, stage: number): string[] => {
    if (stage === Stage.hasFakeMan) {
        return ['', `${done("I got Eadgar's fake man")}.`, `I should give the fake man to the ${red('Troll cook')}`];
    }
    const lines = [
        '',
        done(
            "I got Eadgar's fake man and gave it to the troll cook.\nThe troll cook told me the key to the storeroom is in a\nfake bottom in the kitchen drawers.",
        ),
    ];
    if (stage === Stage.gaveFakeMan) {
        return [...lines, '', `I should get the ${red('key to the storeroom ')}and unlock it.`];
    }
    lines.push('', done("I've unlocked the storeroom!"));
    if (stage > Stage.unlockedStoreroom) {
        return [
            ...lines,
            done('I snuck into the storeroom and got some goutweed. I gave\nit to Sanfew and he taught me the Trollheim Teleport spell.'),
            '',
            QUEST_COMPLETE,
        ];
    }
    return player.inventory.has(Item.goutweed)
        ? [
              ...lines,
              done('I snuck into the storeroom and got some goutweed.'),
              `I should bring this to ${red('Sanfew and collect my reward.')}`,
          ]
        : [...lines, `I should sneak in and get some ${red('goutweed')}`];
};

const page = (player: Player): string => {
    const stage = stageOf(player);
    const lines = beforeThePlan(stage);
    if (stage === Stage.needsParrot) {
        lines.push('', `I need to bring Eadgar a ${red('parrot ')}from the ${red('Zoo')}`);
    }
    if (stage >= Stage.knowsThePlan) {
        lines.push(...thePlan(player, stage));
    }
    if (stage >= Stage.hasFakeMan) {
        lines.push(...theStoreroom(player, stage));
    }
    return journal(...lines);
};

export const EADGARS_RUSE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Sanfew')} after\ncompleting the ${red('Druidic Ritual')} quest in ${red('Taverley')}. To complete\nthis quest I need ${red('Level 31 Herblore')}. I also need to have\nrescued ${red('Mad Eadgar')} from the ${red('Troll Stronghold')}`,
    ),
    ...Object.fromEntries(
        Object.values(Stage)
            .filter(stage => stage !== Stage.notStarted)
            .map(stage => [stage, page]),
    ),
    complete: page,
};
