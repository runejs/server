import type { ActionHook } from '@engine/action/hook/action-hook';
import { actionHookMap } from '@engine/plugins/loader';
import { type Child, deadButtons } from './buttons';

describe("an interface's buttons", () => {
    const LAYER: Child = { type: 0, menuType: 1, hintText: 'Build Dugout Canoe' };
    const button = (hintText: string): Child => ({ type: 4, menuType: 1, hintText });
    const faults = (hooks: object[], children: Record<string, Child>): string[] => {
        const before = actionHookMap.button;
        actionHookMap.button = hooks.map(hook => ({ type: 'button', handler: () => undefined, ...hook })) as unknown as ActionHook[];
        try {
            return deadButtons(() => children);
        } finally {
            actionHookMap.button = before;
        }
    };

    it('are in order when each that is sent is named, by one hook or more', () => {
        const children = { 6: LAYER, 25: button('Make dugout canoe'), 26: button('Make stable dugout canoe') };
        expect(
            faults(
                [
                    { widgetId: 52, buttonIds: 25 },
                    { widgetIds: [52], buttonIds: [26] },
                ],
                children,
            ),
        ).toEqual([]);
    });

    it('are told of when the layer about one is named in its stead', () => {
        expect(faults([{ widgetId: 52, buttonIds: [6] }], { 6: LAYER, 25: button('Make dugout canoe') })).toEqual([
            '52:25 "Make dugout canoe" is answered by nothing',
            '52:6 is answered, and no client sends it',
        ]);
    });

    it('cannot be told apart behind a hook that names none, and closing is no button', () => {
        expect(faults([{ widgetId: 52 }], { 25: button('Make dugout canoe') })).toEqual([]);
        expect(faults([{ widgetId: 52, buttonIds: 25 }], { 25: button('Make'), 41: { type: 5, menuType: 3 } })).toEqual([]);
    });
});
