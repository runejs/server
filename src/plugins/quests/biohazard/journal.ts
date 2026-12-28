import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Item, Stage, carries, stageOf } from './stages';

/**
 * Lost City 377's biohazard_journal.rs2, as it stands, slips and all ("Gounds").
 *
 * UNVERIFIED (CB-121): the words and how the lines break: no picture or film of our own shows a page. A film of 2006 would settle them.
 */
const overTheWall = (player: Player, stage: number): string[] => {
    const lines = [done("I've spoken to Elena, the Mourners stole her distillator")];
    if (stage === Stage.started) {
        return [...lines, '', `I need to talk to ${red('Jerico')} about getting over the wall and\ninto ${red('West Ardougne')}`];
    }
    lines.push('', done("I've spoken to Jerico about getting into West Ardougne"));
    if (stage === Stage.knowsOfOmart) {
        return [
            ...lines,
            '',
            `${red('Omart')} will be able to get me over the wall`,
            `He's waiting at the ${red('South')} end of the wall`,
        ];
    }
    if (stage === Stage.threwFeed) {
        return [...lines, '', "I've chucked some birdfeed onto the Watch Tower"];
    }
    if (stage === Stage.freedPigeons) {
        return [
            ...lines,
            '',
            'The Watch Tower is now surrounded by flapping pigeons!',
            'Maybe I can sneak over the wall while the mourners are\ndistracted',
        ];
    }
    lines.push('', done("I've crossed the wall into West Ardougne"), done('Omart and Kilron will stay to help me out again'));
    if (stage < Stage.hasDistillator) {
        lines.push('', `Somewhere in this city is ${red("Elena's distillator")} - I must find\nit and return it to her`);
    }
    if (stage === Stage.spoiltStew) {
        lines.push(
            '',
            "I have rather unkindly poisoned the mourners' stew by\nputting rotten apples into it!",
            "At least the mourners aren't very nice people, so I don't\nfeel bad about this",
        );
    }
    if (stage === Stage.hasDistillator) {
        lines.push(
            '',
            done("I managed to find Elena's distillator"),
            ...(carries(player, Item.distillator)
                ? [`Now I can return the ${red('distillator')} to ${red('Elena')}`]
                : [
                      `I seem to have mislaid the ${red('distillator')}`,
                      `I had better try to find another, or ${red('Elena')} will be upset`,
                  ]),
        );
    }
    return lines;
};

const toVarrock = (player: Player, stage: number): string[] => {
    const lines = ['', done("I've found Elena's Distillator and returned it to her")];
    if (stage === Stage.gaveDistillator) {
        const has = (item: string, line: string): string[] => (carries(player, item) ? [done(line)] : []);
        return [
            ...lines,
            '',
            `Elena's asked me to take the following items to ${red('Guidor')} who\nlives in ${red('Varrock')}`,
            `${red('Plague Sample')} from ${red('Elena')}`,
            ...has(Item.sample, 'Elena gave me the Plague Sample'),
            red('Liquid Honey'),
            ...has(Item.honey, 'I have the Liquid Honey'),
            red('Sulphuric Broline'),
            ...has(Item.broline, 'I have the Sulphuric Broline'),
            red('Ethenea'),
            ...has(Item.ethenea, 'I have the Ethenea'),
            `${red('Touch Paper')} from the ${red('Chemist')} in ${red('Rimmington')}`,
        ];
    }
    lines.push('', done('Elena gave me some chemicals to take to Guidor'));
    if (stage === Stage.hasTouchPaper) {
        return [
            ...lines,
            '',
            `The Varrock guards are out looking for someone carrying\nsuspicious materials. I must smuggle the items to ${red('Guidor')}\nsecretly`,
        ];
    }
    lines.push('', done("I've given all the items to Guidor"));
    if (stage === Stage.knowsTheTruth) {
        return [
            ...lines,
            '',
            `${red("Guidor's")} findings were very interesting`,
            `Apparently there is no ${red('Plague')}!`,
            'I should see what Elena thinks of this',
        ];
    }
    return lines;
};

const page = (player: Player): string => {
    const stage = stageOf(player);
    const lines = overTheWall(player, stage);
    if (stage >= Stage.gaveDistillator) {
        lines.push(...toVarrock(player, stage));
    }
    if (stage === Stage.toldElena) {
        lines.push(
            '',
            done("I've told Elena Guidor's findings, she was horrified!"),
            '',
            `I need to confront the ${red('King of East Ardougne')}`,
        );
    }
    if (stage > Stage.toldElena) {
        lines.push(
            '',
            done("I've spoken to King Lathas, he admits the Plague was fake!"),
            '',
            done('I have been given permission to use the Royal Training\nGounds which are located North West of Ardougne'),
            '',
            QUEST_COMPLETE,
        );
    }
    return journal(...lines);
};

export const BIOHAZARD_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(`I can start this quest by speaking to ${red('Elena')} who is in ${red('East\nArdougne')}`),
    ...Object.fromEntries(
        Object.values(Stage)
            .filter(stage => stage !== Stage.notStarted)
            .map(stage => [stage, page]),
    ),
    complete: page,
};
