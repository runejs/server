import { readFileSync } from 'fs';
import { join } from 'path';
import { readPack, walk } from '../npc-combat-import';

export type Kind = 'loc' | 'npc' | 'obj';
/** Whether the source scripts an option: `-` where it has no such id (added since, or no name in its packs). */
export type Scripted = 'yes' | 'no' | '-';

/**
 * Which options a source in Lost City's layout has a script for: a trigger (`[oploc1,poordoor]`) on the type itself or on
 * its category (`[oploc1,_door]`). Community scripts, so a yes says there is something to port and check, and a no
 * proves nothing.
 */
export class Scripts377 {
    private readonly names: Record<Kind, Map<number, string>>;
    private readonly categories: Record<Kind, Map<string, string>>;
    private readonly triggers = new Set<string>();

    public constructor(source: string) {
        const scripts = join(source, 'scripts');
        const names = (kind: Kind): Map<number, string> =>
            new Map([...readPack(join(source, 'pack', `${kind}.pack`))].map(([name, id]) => [id, name]));
        this.names = { loc: names('loc'), npc: names('npc'), obj: names('obj') };
        const categories = (kind: Kind): Map<string, string> => {
            const found = new Map<string, string>();
            for (const file of walk(scripts, `.${kind}`)) {
                let name = '';
                for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
                    name = line.match(/^\[(.+)\]$/)?.[1] ?? name;
                    const category = line.match(/^category=(.+)$/);
                    if (category) {
                        found.set(name, category[1].trim());
                    }
                }
            }
            return found;
        };
        this.categories = { loc: categories('loc'), npc: categories('npc'), obj: categories('obj') };
        for (const file of walk(scripts, '.rs2')) {
            for (const [, trigger, subject] of readFileSync(file, 'utf8').matchAll(/^\[((?:op|ap)(?:loc|npc|held)[1-5]),([^\],]+)\]/gm)) {
                this.triggers.add(`${trigger.slice(2)},${subject}`);
            }
        }
    }

    /** `option` counts from 1. */
    public has(kind: Kind, id: number, option: number): Scripted {
        const name = this.names[kind].get(id);
        if (name === undefined) {
            return '-';
        }
        const trigger = `${kind === 'obj' ? 'held' : kind}${option}`;
        const category = this.categories[kind].get(name);
        return this.triggers.has(`${trigger},${name}`) || (category !== undefined && this.triggers.has(`${trigger},_${category}`))
            ? 'yes'
            : 'no';
    }
}
