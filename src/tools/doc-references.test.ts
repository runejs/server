import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * The project's plans, audits and task lists are private: nothing public may send a reader to them. Comments,
 * hooks, configs and docs name docs/ instead, and every `docs/<file>.md#<anchor>` they name must be a heading there.
 */
const ROOT = join(__dirname, '..', '..');

/** A plan, proposal, audit, review or gaps file (`MODS-PLAN.md`, `COMBAT-GAPS`), or the task list. */
const PRIVATE_DOC = /\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-(?:PLAN|PROPOSAL|GAPS|AUDIT|REVIEW)(?:\.md)?\b|\btasks\.md\b/;

/** A reference to one of the public docs, with its anchor. */
const DOC_LINK = /docs\/([A-Z][A-Z0-9-]*\.md)(?:#([a-z0-9_-]+))?/g;

const TEXT = /\.(ts|js|json|md)$/;

const walk = (dir: string): string[] =>
    !existsSync(dir)
        ? []
        : readdirSync(dir).flatMap(name => {
              const path = join(dir, name);
              if (statSync(path).isDirectory()) {
                  // A mod's cache/ is binary; src/engine/cache is source, read like the rest
                  const modCache = name === 'cache' && relative(join(ROOT, 'mods'), dir).split(/[\\/]/).length === 1;
                  return name === 'node_modules' || modCache ? [] : walk(path);
              }
              return TEXT.test(name) ? [path] : [];
          });

const files = (): string[] => [
    ...walk(join(ROOT, 'src')),
    ...walk(join(ROOT, 'mods')),
    ...walk(join(ROOT, 'data', 'config')),
    ...walk(join(ROOT, 'docs')),
    ...['README.md', 'CONTRIBUTING.md', 'FEATURES.md'].map(name => join(ROOT, name)).filter(existsSync),
];

/** A heading's anchor, as GitHub makes it: lower case, spaces to hyphens, other punctuation gone. */
const anchorOf = (heading: string): string =>
    heading
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9 _-]/g, '')
        .replace(/ /g, '-');

const anchors = (doc: string): Set<string> =>
    new Set(
        readFileSync(join(ROOT, 'docs', doc), 'utf8')
            .split('\n')
            .filter(line => /^#{1,6} /.test(line))
            .map(line => anchorOf(line.replace(/^#+ /, ''))),
    );

describe('references to the docs', () => {
    it('never name a private plan, audit or task list', () => {
        const found = files().flatMap(path =>
            readFileSync(path, 'utf8')
                // A name a comment breaks at its hyphen ("DYNAMIC-QUESTS-" then " * PLAN.md") is read whole
                .replace(/-\n\s*(?:\*|\/\/)?\s*(?=[A-Z])/g, '-')
                .split('\n')
                .map((line, index) => ({ line, index }))
                .filter(({ line }) => PRIVATE_DOC.test(line) && !path.endsWith('doc-references.test.ts'))
                .map(({ line, index }) => `${relative(ROOT, path)}:${index + 1}: ${line.trim().slice(0, 100)}`),
        );
        expect(found).toEqual([]);
    });

    it('name docs and headings that exist', () => {
        const known = new Map<string, Set<string>>();
        const broken: string[] = [];
        for (const path of files()) {
            for (const [, doc, anchor] of readFileSync(path, 'utf8').matchAll(DOC_LINK)) {
                if (!existsSync(join(ROOT, 'docs', doc))) {
                    broken.push(`${relative(ROOT, path)} names docs/${doc}, which is not there`);
                    continue;
                }
                if (!known.has(doc)) {
                    known.set(doc, anchors(doc));
                }
                if (anchor && !known.get(doc)!.has(anchor)) {
                    broken.push(`${relative(ROOT, path)} names docs/${doc}#${anchor}, which is no heading there`);
                }
            }
        }
        expect(broken).toEqual([]);
    });
});
