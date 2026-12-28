import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import * as transcribed from './journals-of-2007.json';

/**
 * Our journals held against both games' of today. RuneScape and Old School parted from the game of August 2007, and their wikis have the pages of
 * 34 and 13 of our quests (Transcript:<quest>/Journal). The json has every line of theirs that stands in ours, letter for letter: 240 and 73. What
 * is not in it they have in other words, for a quest rewritten since or a page only one of them has: plans/server/review/journals-of-2007.md.
 *
 * It reads what our journals are written with, not what a player at some stage is shown: it holds the words, and each quest's own tests its pages.
 */
const letters = (text: string): string =>
    text
        .replace(/<[^<>]*>|@[a-z]{3}@/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

/** Where a text is put together as it is shown: a name, a count, a word that depends. */
const HOLE = '{}';
const MARKED = /^(red|done)$/;

/** What a string says, with the marked words inside it in their places. */
const saidBy = (node: ts.Expression): string => {
    if (ts.isStringLiteralLike(node)) {
        return node.text;
    }
    if (ts.isTemplateExpression(node)) {
        return node.head.text + node.templateSpans.map(({ expression, literal }) => saidBy(expression) + literal.text).join('');
    }
    if (ts.isCallExpression(node) && node.arguments.length === 1 && MARKED.test(node.expression.getText())) {
        return saidBy(node.arguments[0]);
    }
    return HOLE;
};

/** Every string of a file, in its order, and those inside another once, in it. */
const textsOf = (file: string): string[] => {
    const texts: string[] = [];
    const read = (node: ts.Node): void => {
        if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
            texts.push(saidBy(node));
        } else {
            ts.forEachChild(node, read);
        }
    };
    read(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true));
    return texts;
};

const FOLDER = join('src', 'plugins', 'quests');
const fileOf = (quest: string): string =>
    [join(FOLDER, quest, 'journal.ts'), join(FOLDER, quest, `${quest}.plugin.ts`), join(FOLDER, `${quest}-quest.plugin.ts`)].find(
        existsSync,
    )!;

const escaped = (text: string): string => letters(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('the quest journals', () => {
    const { default: _, ...quests } = transcribed as unknown as Record<string, Record<string, string[]>>;

    it.each(Object.entries(quests))('%s: has every line that a game of today still has of ours', (quest, games) => {
        const texts = textsOf(fileOf(quest));
        const whole = letters(texts.join(''));
        const withHoles = texts
            .filter(text => text.includes(HOLE) && letters(text).length > 14)
            .map(text => new RegExp(`^${text.split(HOLE).map(escaped).join('.*?')}$`));
        const lacking = Object.values(games)
            .flat()
            .filter(line => !whole.includes(letters(line)) && !withHoles.some(text => text.test(letters(line))));
        expect(lacking).toEqual([]);
    });

    it('would miss a word that is changed', () => {
        const whole = letters(textsOf(fileOf('tribal-totem')).join(''));
        const [line] = quests['tribal-totem'].RuneScape;
        expect(whole).toContain(letters(line));
        expect(whole).not.toContain(letters(line.replace(/ \w+/, ' another')));
    });
});
