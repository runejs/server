import { readFileSync } from 'fs';
import { join } from 'path';
import { readPack, walk } from '../npc-combat-import';
import type { Field } from './monsters';

/** What Lost City's config calls each of a monster's values: a property, or a param with a default of its own. */
const PROPERTIES: Partial<Record<Field, string>> = {
    attack: 'attack',
    strength: 'strength',
    defence: 'defence',
    hitpoints: 'hitpoints',
    ranged: 'ranged',
    magic: 'magic',
    respawn: 'respawnrate',
};
const PARAMS: Partial<Record<Field, { name: string; pack?: 'seq' | 'synth' }>> = {
    speed: { name: 'attackrate' },
    attackAnimation: { name: 'attack_anim', pack: 'seq' },
    blockAnimation: { name: 'defend_anim', pack: 'seq' },
    deathAnimation: { name: 'death_anim', pack: 'seq' },
    attackSound: { name: 'attack_sound', pack: 'synth' },
    blockSound: { name: 'defend_sound', pack: 'synth' },
    deathSound: { name: 'death_sound', pack: 'synth' },
};

/** One value in the source: its own words (`goblin_death`), and the number they stand for where they name one. */
export interface SourceValue {
    text: string;
    id?: number;
}

/**
 * The monsters of a source in Lost City's layout, by NPC id. Community scripts, whose values are for the most part from
 * 2004 and 2005: a value here is something to check against, not proof. What it unpacked from the 377 cache
 * (`_unpack/377`) is filled in by hand like the rest; its other unpacked revisions are left out. Its sound pack numbers
 * sounds its own way, so its sounds' names are looked up in ours (`sounds`).
 */
export class Monsters377 {
    private readonly byId = new Map<number, { properties: Map<string, string>; params: Map<string, string> }>();
    private readonly defaults = new Map<string, string>();
    private readonly packs: Record<'seq' | 'synth', ReadonlyMap<string, number>>;
    private readonly sequences: Map<number, string>;

    public constructor(source: string, sounds: ReadonlyMap<string, number>) {
        const pack = (kind: string): Map<string, number> => readPack(join(source, 'pack', `${kind}.pack`));
        const sequences = pack('seq');
        this.packs = { seq: sequences, synth: sounds };
        this.sequences = new Map([...sequences].map(([name, id]) => [id, name]));
        const ids = pack('npc');
        const scripts = join(source, 'scripts');
        // An NPC with a place of its own over the unpacked one
        const files = walk(scripts, '.npc').filter(file => !/_unpack\/(?!377\/)/.test(file));
        for (const file of files.sort((a, b) => Number(b.includes('/_unpack/')) - Number(a.includes('/_unpack/')))) {
            for (const block of readFileSync(file, 'utf8').split(/^(?=\[)/m)) {
                const id = ids.get(block.match(/^\[(.+)\]/)?.[1] ?? '');
                if (id === undefined) {
                    continue;
                }
                const properties = new Map<string, string>();
                const params = new Map<string, string>();
                for (const [, name, value] of block.matchAll(/^(\w+)=(.*)$/gm)) {
                    if (name === 'param') {
                        const comma = value.indexOf(',');
                        params.set(value.slice(0, comma), value.slice(comma + 1).trim());
                    } else {
                        properties.set(name, value.trim());
                    }
                }
                this.byId.set(id, { properties, params });
            }
        }
        for (const file of walk(scripts, '.param')) {
            for (const [, name, value] of readFileSync(file, 'utf8').matchAll(/^\[(\w+)\]\n(?:type=.*\n)?default=(\S+)/gm)) {
                this.defaults.set(name, value);
            }
        }
    }

    public has(id: number): boolean {
        return this.byId.has(id);
    }

    /** What the source writes for a value; undefined where it writes nothing, whatever its default. */
    public valueOf(id: number, field: Field): SourceValue | undefined {
        const monster = this.byId.get(id);
        const param = PARAMS[field];
        const text = param ? monster?.params.get(param.name) : monster?.properties.get(PROPERTIES[field] ?? '');
        return text === undefined ? undefined : { text, id: param?.pack && this.packs[param.pack].get(text) };
    }

    /** The number the source falls back on for an animation or a sound it writes nothing for. */
    public defaultOf(field: Field): SourceValue | undefined {
        const param = PARAMS[field];
        const text = param?.pack && this.defaults.get(param.name);
        return text ? { text, id: this.packs[param!.pack!].get(text) } : undefined;
    }

    /** What it leaves behind when it dies: `bones` unless its config says otherwise, null for nothing; undefined for an NPC not here. */
    public remainsOf(id: number): string | null | undefined {
        const monster = this.byId.get(id);
        if (!monster) {
            return undefined;
        }
        const remains = monster.params.get('death_drop') ?? this.defaults.get('death_drop') ?? 'bones';
        return remains === 'null' ? null : remains;
    }

    /** Whether a sequence is made for the human skeleton, by its name. */
    public isHuman(sequence: number | undefined): boolean {
        return sequence !== undefined && (this.sequences.get(sequence) ?? '').startsWith('human');
    }
}
