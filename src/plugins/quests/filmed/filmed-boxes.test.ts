import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { wrapDialogueText } from '@engine/util/dialogue-lines';
import ts from 'typescript';
import { BLACK_KNIGHTS_FORTRESS } from './black-knights-fortress';
import { DRAGON_SLAYER } from './dragon-slayer';
import { FIGHT_ARENA } from './fight-arena';
import { GOBLIN_DIPLOMACY } from './goblin-diplomacy';
import { LOST_CITY } from './lost-city';
import { PIRATES_TREASURE } from './pirates-treasure';
import { PRIEST_IN_PERIL } from './priest-in-peril';
import { PRINCE_ALI_RESCUE } from './prince-ali-rescue';
import { ROMEO_AND_JULIET } from './romeo-and-juliet';
import { RUNE_MYSTERIES } from './rune-mysteries';
import { THE_KNIGHTS_SWORD } from './the-knights-sword';

// The client's own fonts: where a line breaks is what is tested
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const PLUGINS = join(__dirname, '..', '..');

/** A piece of text as it is written: pieces in one colour or another, `${blue('...')} ${redVoice('...')}`, put together. */
const textOf = (node: ts.Node): string | null => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return node.text;
    }
    if (!ts.isTemplateExpression(node)) {
        return null;
    }
    const pieces = node.templateSpans.map(({ expression, literal }) => {
        const coloured = ts.isCallExpression(expression) && expression.arguments.length === 1 ? textOf(expression.arguments[0]) : null;
        return coloured === null ? null : coloured + literal.text;
    });
    return pieces.includes(null) ? null : node.head.text + pieces.join('');
};

/** Every piece of text in these folders of the plugins, as it is written there, by its words alone. */
const writtenIn = (folders: string[]): Map<string, string[]> => {
    const written = new Map<string, string[]>();
    for (const folder of folders) {
        const files = readdirSync(join(PLUGINS, folder), { recursive: true, encoding: 'utf-8' });
        for (const file of files.filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))) {
            const read = (node: ts.Node): void => {
                const text = textOf(node);
                if (text !== null) {
                    const words = text.replace(/\n/g, ' ');
                    written.set(words, [...(written.get(words) ?? []), text]);
                }
                ts.forEachChild(node, read);
            };
            read(ts.createSourceFile(file, readFileSync(join(PLUGINS, folder, file), 'utf-8'), ts.ScriptTarget.Latest));
        }
    }
    return written;
};

describe.each([
    ['Romeo & Juliet', ROMEO_AND_JULIET, ['quests/romeo-and-juliet']],
    ["Pirate's Treasure", PIRATES_TREASURE, ['quests/pirates-treasure']],
    ["The Knight's Sword", THE_KNIGHTS_SWORD, ['quests/the-knights-sword', 'npcs/varrock']],
    ['Goblin Diplomacy', GOBLIN_DIPLOMACY, ['quests/goblin-diplomacy']],
    ['Fight Arena', FIGHT_ARENA, ['quests/fight-arena']],
    ['Lost City', LOST_CITY, ['quests/lost-city', 'npcs/entrana', 'travel']],
    ["Black Knights' Fortress", BLACK_KNIGHTS_FORTRESS, ['quests/black-knights-fortress']],
    ['Rune Mysteries', RUNE_MYSTERIES, ['quests/rune-mysteries']],
    ['Prince Ali Rescue', PRINCE_ALI_RESCUE, ['quests/prince-ali-rescue', 'quests/goblin-diplomacy', 'quests/dragon-slayer']],
    ['Dragon Slayer', DRAGON_SLAYER, ['quests/dragon-slayer']],
    ['Priest in Peril', PRIEST_IN_PERIL, ['quests/priest-in-peril', 'quests/shield-of-arrav']],
] as const)('%s, as filmed', (_, boxes, folders) => {
    const written = writtenIn([...folders]);

    it('has every box of the film word for word', () => {
        expect(boxes.filter(([, box]) => !written.has(box.replace(/\|/g, ' ')))).toEqual([]);
    });

    it('breaks them where the film does', () => {
        const otherwise = boxes.flatMap(([time, box]) => {
            const lines = written.get(box.replace(/\|/g, ' ')) ?? [];
            // Beside a head or an item, or without either, where a line may run further
            const ours = lines.flatMap(line => (['ACTOR', 'TEXT'] as const).map(type => wrapDialogueText(line, type).join('|')));
            return ours.includes(box) ? [] : [{ time, film: box, ours }];
        });
        expect(otherwise).toEqual([]);
    });
});
