import { relative } from 'path';
import * as ts from 'typescript';

/** Whether a type allows for nothing: a field that may be missing, a search that may find none. */
const mayBeNothing = (type: ts.Type): boolean =>
    (type.isUnion() ? type.types : [type]).some(({ flags }) => (flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) !== 0);

const isText = (type: ts.Type): boolean =>
    (type.isUnion() ? type.types : [type]).every(({ flags }) => (flags & ts.TypeFlags.StringLike) !== 0);

/** Said to whoever runs the server or writes its content, or thrown: no player reads it. */
const notToPlayers = (node: ts.Node): boolean => {
    for (let at: ts.Node | undefined = node; at; at = at.parent) {
        if (ts.isThrowStatement(at) || (ts.isNewExpression(at) && /Error$/.test(at.expression.getText()))) {
            return true;
        }
        if (ts.isCallExpression(at) && /^(logger|console)\.|^problems\.push$|^failure$/.test(at.expression.getText())) {
            return true;
        }
        if (ts.isStatement(at)) {
            return false;
        }
    }
    return false;
};

/**
 * The texts in the folders given that a player may read as "You steal 30 undefineds.": a template with a value in it whose type
 * allows for nothing, and one said to be there with a `!`, in a template or handed on as a text of its own.
 */
export const textHoles = (folders: string[], sources?: { files: string[]; options: ts.CompilerOptions }): string[] => {
    const config = ts.getParsedCommandLineOfConfigFile('tsconfig.json', {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} })!;
    const files = sources?.files ?? config.fileNames.filter(file => !file.endsWith('.test.ts'));
    const program = ts.createProgram(files, { ...config.options, ...sources?.options, noEmit: true });
    const checker = program.getTypeChecker();
    const holes: string[] = [];
    for (const source of program.getSourceFiles()) {
        const file = relative(process.cwd(), source.fileName);
        if (!folders.some(folder => file.startsWith(folder))) {
            continue;
        }
        const add = (value: ts.Node, text: ts.Node): void => {
            const line = source.getLineAndCharacterOfPosition(value.getStart()).line + 1;
            holes.push(`${file}:${line} ${value.getText()} in ${text.getText().replace(/\s+/g, ' ').slice(0, 120)}`);
        };
        const look = (node: ts.Node): void => {
            if (ts.isTemplateExpression(node) && !notToPlayers(node)) {
                for (const { expression } of node.templateSpans) {
                    if (ts.isNonNullExpression(expression) || mayBeNothing(checker.getTypeAtLocation(expression))) {
                        add(expression, node);
                    }
                }
            }
            if (ts.isCallExpression(node) && /(^|\.)(sendMessage|say|box|mesbox)$/.test(node.expression.getText())) {
                for (const argument of node.arguments) {
                    if (ts.isNonNullExpression(argument) && isText(checker.getTypeAtLocation(argument))) {
                        add(argument, node);
                    }
                }
            }
            ts.forEachChild(node, look);
        };
        look(source);
    }
    return holes;
};
