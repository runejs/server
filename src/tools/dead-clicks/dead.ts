import { findNpc, findObject, itemMap, npcDefinition } from '@engine/config/config-handler';
import type { NpcDetails } from '@engine/config/npc-config';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { type Answer, groundItemAnswer, itemAnswer, npcAnswer, objectAnswer, pinnedObjectIds } from './answers';
import type { Tile } from './places';

/** An option on an object, NPC or item, by where the cache has it, and whether anything answers it. */
export interface Option {
    option: string;
    /** Its place among the options, from 0. */
    index: number;
    answer: Answer;
    /** What it is called when it shows this option. */
    name: string;
    /** Shown so only once something has changed it. */
    later: boolean;
}

const real = (option: string | null | undefined): option is string => !!option && option.toLowerCase() !== 'hidden';

const isFirst = (options: (string | null)[], index: number): boolean => options.findIndex(real) === index;

/** What an object or NPC can show as: itself, or each of the forms a varbit or varp turns it into; the first is a new player's. */
const formsOf = <T>(
    self: T,
    children: (number | undefined)[] | undefined,
    find: (id: number) => T | null,
): { form: T; later: boolean; morphed: boolean }[] => {
    if (!children?.length) {
        return [{ form: self, later: false, morphed: false }];
    }
    const forms = new Map<number, { form: T; later: boolean; morphed: boolean }>();
    children.forEach((child, value) => {
        const form = child !== undefined && child >= 0 && child !== 65535 && !forms.has(child) ? find(child) : null;
        if (form) {
            forms.set(child!, { form, later: value !== 0, morphed: true });
        }
    });
    return [...forms.values()];
};

/** The options of an object standing at a tile, asked once for each id, or for each tile of one some hook is pinned for. */
export const objectOptions = (): ((object: LandscapeObject, at: Tile) => Option[]) => {
    const pinned = pinnedObjectIds();
    const known = new Map<string, Option[]>();
    return (object, at) => {
        const key = `${object.objectId}${pinned.has(object.objectId) ? `|${at.x},${at.y},${at.level}` : ''}`;
        let options = known.get(key);
        if (!options) {
            const config = findObject(object.objectId);
            const position = new Position(at.x, at.y, at.level);
            options = !config
                ? []
                : formsOf(config, config.configChangeDest, findObject).flatMap(({ form, later }) =>
                      (form.options ?? []).flatMap((given, index) =>
                          real(given)
                              ? [
                                    {
                                        option: given.toLowerCase(),
                                        index,
                                        answer: objectAnswer(object, form, position, given.toLowerCase(), isFirst(form.options, index)),
                                        name: form.name ?? '(no name)',
                                        later,
                                    },
                                ]
                              : [],
                      ),
                  );
            known.set(key, options);
        }
        return options;
    };
};

const npcOf = (key: string | number): NpcDetails | null => {
    try {
        return findNpc(key);
    } catch {
        return null;
    }
};

/** The options of an NPC a spawn list names, with the NPC each is shown on: itself or what it turns into. */
export const npcOptions = (key: string): (Option & { npc: NpcDetails; shown: NpcDetails })[] => {
    const npc = npcOf(key);
    if (!npc) {
        return [];
    }
    // As the NPC in the world has them (Npc.applyDetails): its forms and options are its cache definition's
    const definition = npcDefinition(npc.gameId);
    return formsOf(npc, definition?.childrenIds, npcOf).flatMap(({ form, later, morphed }) =>
        ((morphed ? form.options : undefined) ?? definition?.options ?? npc.options ?? []).flatMap((given, index, options) =>
            real(given)
                ? [
                      {
                          option: given.toLowerCase(),
                          index,
                          answer: npcAnswer(
                              npc,
                              morphed ? form : null,
                              new Position(0, 0, 0),
                              given.toLowerCase(),
                              isFirst(options, index),
                          ),
                          name: form.name ?? '(no name)',
                          later,
                          npc,
                          shown: form,
                      },
                  ]
                : [],
        ),
    );
};

/** Every item's options in the inventory; notes have none of their own. */
export const itemOptions = (): (Omit<Option, 'later'> & { key: string; id: number })[] =>
    Object.values(itemMap)
        .filter(item => !item.key.endsWith(':noted'))
        .flatMap(item =>
            (item.inventoryOptions ?? []).flatMap((given, index) =>
                real(given)
                    ? [
                          {
                              ...itemAnswer(item.gameId, index + 1, isFirst(item.inventoryOptions!, index)),
                              index,
                              name: item.name ?? item.key,
                              key: item.key,
                              id: item.gameId,
                          },
                      ]
                    : [],
            ),
        );

/** Every item's options as it lies on the ground, but Take, which every item has. */
export const groundItemOptions = (): (Omit<Option, 'later'> & { key: string })[] =>
    Object.values(itemMap)
        .filter(item => !item.key.endsWith(':noted'))
        .flatMap(item =>
            (item.groundOptions ?? []).flatMap((given, index) => {
                const asked =
                    real(given) && given.toLowerCase() !== 'take'
                        ? groundItemAnswer(item.gameId, index + 1, isFirst(item.groundOptions!, index))
                        : undefined;
                return asked ? [{ ...asked, index, name: item.name ?? item.key, key: item.key }] : [];
            }),
        );
