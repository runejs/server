import { findItem, findObject, itemMap, npcDefinition, npcSpawns } from '@engine/config/config-handler';
import type { NpcSpawn } from '@engine/config/npc-spawn-config';
import type { ExamineCache } from '@engine/world/config/examine-data';
import type { ObjectConfig } from '@runejs/filestore';
import { definedNpc } from '../hollow-monsters/npcs';
import type { Kind } from './texts-377';

/** A thing the client offers Examine on, by the id it sends: what an object or NPC shows as, not what it is under a varbit. */
export interface Examined {
    kind: Kind;
    id: number;
    name: string;
    /** What the server answers; null for nothing at all. */
    text: string | null;
    /** An item's or an NPC's key. */
    key?: string;
}

const formsOf = <T>(self: T, children: (number | undefined)[] | undefined, find: (id: number) => T | null): T[] =>
    children?.length ? [...new Set(children)].flatMap(id => (id === undefined || id < 0 || id === 65535 ? [] : (find(id) ?? []))) : [self];

/** The client's own rule (GameObjectDefinition.method605): scenery with options, or drawn as a whole object, not a wall or a floor. */
const isPointedAt = ({ options, hasOptions, rendering }: ObjectConfig): boolean => {
    const { objectModels, objectModelTypes } = rendering as { objectModels?: number[]; objectModelTypes?: number[] | null };
    return hasOptions || !!options?.some(Boolean) || (!!objectModels && (!objectModelTypes || objectModelTypes[0] === 10));
};

const known = new Map<number, ObjectConfig[]>();
/** What a placed object can be examined as; nothing for one the client does not point at, or that has no name. */
export const objectForms = (id: number): ObjectConfig[] => {
    let forms = known.get(id);
    if (!forms) {
        const config = findObject(id);
        // Whether it can be pointed at is the placed object's to say, its name the shown one's
        forms = config && isPointedAt(config) ? formsOf(config, config.configChangeDest, findObject).filter(({ name }) => !!name) : [];
        known.set(id, forms);
    }
    return forms;
};

export const examinedObject = ({ gameId: id, name }: ObjectConfig, texts: ExamineCache): Examined => ({
    kind: 'object',
    id,
    name: name!,
    text: texts.getObject(id),
});

/** What a spawned NPC can be examined as. */
export const examinedNpcs = (key: string, texts: ExamineCache): Examined[] => {
    const npc = definedNpc(key);
    if (!npc) {
        return [];
    }
    const definition = npcDefinition(npc.details.gameId);
    return formsOf(definition, definition?.childrenIds, npcDefinition).flatMap(form =>
        form?.name && form.clickable !== false
            ? [{ kind: 'npc', id: form.gameId, name: form.name, text: texts.getNpc(form.gameId), key } as const]
            : [],
    );
};

/** An item, a bank note among them: its config's words, else the data file's (item-examine.ts). */
export const examinedItem = (key: string, texts: ExamineCache): Examined => {
    const { gameId: id, name, examine } = itemMap[key];
    return { kind: 'item', id, name: name ?? key, text: examine || texts.getItem(id), key };
};

export const isNote = (key: string): boolean => findItem(key)?.bankNoteTemplate !== undefined && key.endsWith(':noted');

/** What a note says in the client of revision 377, whose items made their own (ObjType.genCert in Lost City's engine). */
export const noteText = (name: string): string => `Swap this note at any bank for ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}.`;

/** Words that are nobody's: left where a text should be. "Examine what?" is not one: Jagex wrote it for camouflage. */
export const isPlaceholder = (text: string): boolean =>
    /^(null|none|n\/?a|todo|tbd|unknown|placeholder|examine|test|[?.\-\s]*)$/i.test(text.trim());

export const lacks = ({ text }: Examined): 'missing' | 'placeholder' | null =>
    !text ? 'missing' : isPlaceholder(text) ? 'placeholder' : null;

export const npcKeys = (spawns: readonly NpcSpawn[] = npcSpawns): string[] => [...new Set(spawns.map(({ npcKey }) => npcKey))];
