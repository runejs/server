import { getActionHooks } from '@engine/action/hook/action-hook';
import type { ButtonActionHook } from '@engine/action/pipe/button.action';

/** What the cache has of an interface's child, as far as a click on it goes. */
export interface Child {
    type: number;
    /** How the client answers a click: 1, 4 and 5 are sent to the server as a button. */
    menuType?: number;
    hintText?: string;
    text?: string;
}

const LAYER = 0;
const SENT = [1, 4, 5];

/** Buttons with nothing to do, by interface: each needs its reason here. */
const NOTHING_TO_DO: Record<number, readonly number[]> = {
    // Hangman: the letters put together and the word, which are text to read
    393: [28, 29],
    // "You are in Lumbridge." and the other three, on the canoes' map
    53: [56, 57, 58, 59],
    // The claw's panel in the Evil Twin's room: a lit lamp in a layer that is hidden, and that nothing shows
    240: [34],
    // The rooms' pictures, each under the box of its room, which takes the click
    402: Array.from({ length: 27 }, (_, picture) => 80 + picture),
};

/** One, a list or none, without the gaps a list read from a JSON file can have. */
const listed = (value: number | number[] | undefined): number[] => [value].flat().filter(each => each !== undefined);

/** Whether the client tells the server of a click there: never of one on a layer, whatever the cache says of it. */
const isSent = ({ type, menuType }: Child): boolean => type !== LAYER && SENT.includes(menuType ?? 0);

/**
 * The buttons that do nothing when a player clicks them, on every interface whose hooks name their buttons, and the ones named
 * that no client sends: the one is mostly there because of the other. A hook that names none answers for all of its interface,
 * and what it makes of each cannot be told from here: name them.
 */
export const deadButtons = (childrenOf: (widgetId: number) => Record<string, Child>): string[] => {
    const byWidget = new Map<number, ButtonActionHook[]>();
    for (const hook of getActionHooks<ButtonActionHook>('button')) {
        for (const widgetId of [...listed(hook.widgetId), ...listed(hook.widgetIds)]) {
            byWidget.set(widgetId, [...(byWidget.get(widgetId) ?? []), hook]);
        }
    }
    return [...byWidget].flatMap(([widgetId, hooks]) => {
        const named = new Set(hooks.flatMap(hook => listed(hook.buttonIds)));
        const answersAll = hooks.some(hook => hook.buttonIds === undefined);
        const silent = NOTHING_TO_DO[widgetId] ?? [];
        const children = childrenOf(widgetId);
        const unsent = [...named].filter(id => !children[id] || !isSent(children[id]));
        const unanswered = Object.keys(children)
            .map(Number)
            .filter(id => !answersAll && isSent(children[id]) && !named.has(id) && !silent.includes(id));
        return [
            ...unanswered.map(id => `${widgetId}:${id} "${children[id].hintText || children[id].text || ''}" is answered by nothing`),
            ...unsent.map(id => `${widgetId}:${id} is answered, and no client sends it`),
        ];
    });
};
