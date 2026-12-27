import ts from 'typescript';
import { readTalks } from './read';

const ROOT = '/server';
const ENGINE = `${ROOT}/src/engine/world/actor/dialogue.ts`;
const HOUSE: Record<string, string> = {
    [ENGINE]: `
        export type DialogueTree = Function[];
        class DialogueFunction { constructor(public execute: Function) {} }
        class GoToAction { constructor(public to: Function) {} }
        export class TitledOptions { constructor(public title: string, public choices: unknown[]) {} }
        export const execute = (execute: Function): any => new DialogueFunction(execute);
        export const leadTo = (answer: Function): any => new GoToAction(answer);
        export const titled = (title: string, choices: unknown[]): TitledOptions => new TitledOptions(title, choices);
        export const dialogue = async (participants: unknown[], tree: DialogueTree): Promise<boolean> => true;`,
    [`${ROOT}/src/plugins/quests/conversation.ts`]: `
        import { dialogue } from '../../engine/world/actor/dialogue';
        export const converse = async (participants: unknown[], parts: any, start: string) => dialogue(participants, parts[start]());`,
};
const OPENS = `import { type DialogueTree, dialogue, execute, leadTo, titled } from '../engine/world/actor/dialogue';
    import { converse } from './quests/conversation';
    enum Emote { HAPPY = 'HAPPY' }
    const happy = Emote.HAPPY;
    declare const player: object; declare const npc: object;`;

/** Reads a plugin of these lines, beside a house of nothing but the dialogue. */
const reads = (plugin: string, others: Record<string, string> = {}) => {
    const path = `${ROOT}/src/plugins/plugin.ts`;
    const beside = Object.entries(others).map(([name, text]) => [`${ROOT}/src/plugins/${name}`, `${OPENS}\n${text}`]);
    const sources: Record<string, string> = { ...HOUSE, ...Object.fromEntries(beside), [path]: `${OPENS}\n${plugin}` };
    const options: ts.CompilerOptions = { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS, noLib: true };
    const host: ts.CompilerHost = {
        fileExists: file => file in sources,
        readFile: file => sources[file],
        getSourceFile: (file, target) => (file in sources ? ts.createSourceFile(file, sources[file], target, true) : undefined),
        getDefaultLibFileName: () => 'lib.d.ts',
        writeFile: () => undefined,
        getCurrentDirectory: () => ROOT,
        getCanonicalFileName: file => file,
        useCaseSensitiveFileNames: () => true,
        getNewLine: () => '\n',
    };
    const program = ts.createProgram(Object.keys(sources), options, host);
    const files = program.getSourceFiles().filter(({ fileName }) => fileName.includes('/plugins/'));
    return readTalks(program, files, ROOT);
};
const missing = (plugin: string, others?: Record<string, string>): string[] => reads(plugin, others).faults.map(({ speaker }) => speaker);

describe('the speakers of our talks', () => {
    it('are found where nobody is entered for them, and named with the line and the talk', () => {
        const { faults, lines, unread } = reads(`
            dialogue([player, { npc, key: 'dunstan' }], [
                player => [happy, 'Hello.'],
                dunstan => [happy, 'Hi!'],
                mender => [happy, 'I mend.'],
            ]);`);
        expect(faults).toEqual([
            { speaker: 'mender', line: 'src/plugins/plugin.ts:10', talk: 'src/plugins/plugin.ts:7', entered: ['dunstan'] },
        ]);
        expect([lines, unread]).toEqual([2, []]);
    });

    it("are found in another file's tree that is spread into an answer, as Dunstan's mending was", () => {
        const others = {
            'mend.ts': `export const asksToMend = (player: object): DialogueTree => [mender => [happy, 'Of course.'], execute(() => 1)];`,
        };
        const talk = (alsoEntered: string) => `
            import { asksToMend } from './mend';
            const says = (player: object): DialogueTree => [
                dunstan => [happy, 'Well?'],
                options => ['Mend this.', [player => [happy, 'Mend this.'], ...asksToMend(player)], 'Bye.', []],
            ];
            export const talkToDunstan = async () => dialogue([player, { npc, key: 'dunstan' }${alsoEntered}], says(player));`;
        expect(missing(talk(''), others)).toEqual(['mender']);
        expect(missing(talk(`, { npc, key: 'mender' }`), others)).toEqual([]);
    });

    it('are looked for through a function of the talk, by each of its calls', () => {
        const plugin = `
            const talk = (key: string, tree: DialogueTree) => dialogue([player, { npc, key }], tree);
            export const one = () => talk('cook', [cook => [happy, 'Soup.']]);
            export const other = () => talk('baker', [cook => [happy, 'Bread.']]);`;
        expect(reads(plugin).faults.map(({ line, entered }) => [line, entered])).toEqual([['src/plugins/plugin.ts:9', ['baker']]]);
    });

    it.each([
        ['a menu with a title', `[options => titled('Buy?', ['Yes.', [ghost => [happy, 'Boo.']]])]`],
        ['a tree led to', `[leadTo(() => [ghost => [happy, 'Boo.']])]`],
        ['either way of a condition', `[...(player ? [cook => [happy, 'Hi.']] : [ghost => [happy, 'Boo.']])]`],
        ['a table by stage', `({ 1: [cook => [happy, 'Hi.']], 2: [ghost => [happy, 'Boo.']] } as any)[Number(player)]`],
        ['what is put in later', `(() => { const tree: DialogueTree = []; tree.push(ghost => [happy, 'Boo.']); return tree; })()`],
    ])('are found in %s', (_, tree) => {
        expect(missing(`dialogue([player, { npc, key: 'cook' }], ${tree});`)).toEqual(['ghost']);
    });

    it('are found in the parts of a conversation', () => {
        const parts = `{ start: () => [cook => [happy, 'Hi.']], later: () => [ghost => [happy, 'Boo.']] }`;
        expect(missing(`converse([player, { npc, key: 'cook' }], ${parts}, 'start');`)).toEqual(['ghost']);
    });

    it('are not missed where they are entered at times, and are not judged where nobody can say who is entered', () => {
        expect(missing(`dialogue([player, ...(npc ? [{ npc, key: 'brother' }] : [])], [brother => [happy, 'Hi.']]);`)).toEqual([]);
        const { faults, lines, unread } = reads(`
            declare const somebody: { key: string };
            dialogue([player, { npc, key: somebody.key }], [brother => [happy, 'Hi.']]);`);
        expect([faults, lines, unread]).toEqual([[], 0, ['src/plugins/plugin.ts:8']]);
    });

    it('round in circles are read once', () => {
        const plugin = `
            const asks = (): DialogueTree => [cook => [happy, 'Soup?'], options => ['Which?', [leadTo(tells)], 'No.', []]];
            const tells = (): DialogueTree => [ghost => [happy, 'Pea.'], leadTo(asks)];
            dialogue([player, { npc, key: 'cook' }], asks());`;
        expect(missing(plugin)).toEqual(['ghost']);
    });
});
