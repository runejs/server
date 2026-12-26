import { childrenOf } from '@engine/interface/children';
import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import { filestore } from '@server/game/game-server';
import { whoCalled } from './who-called';

/** What a child of an interface is, by the cache's number for it. */
const LAYER = 0;
const ITEMS = 2;
const BOX = 3;
const TEXT = 4;
const MODEL = 6;
/** Items by their names, in columns: the second screens of a trade and a duel. */
const ITEMS_AS_WORDS = 7;
/** Words under the mouse. */
const TOOLTIP = 8;

/** What each packet about a child needs that child to be: told to any other, the client draws nothing new and says nothing. */
const NEEDS = {
    toggleWidgetVisibility: [LAYER],
    updateWidgetString: [TEXT, TOOLTIP],
    updateWidgetColor: [TEXT, BOX],
    setItemOnWidget: [MODEL],
    setWidgetNpcHead: [MODEL],
    setWidgetPlayerHead: [MODEL],
    playWidgetAnimation: [MODEL],
    updateWidgetModel1: [MODEL],
    setWidgetModelRotationAndZoom: [MODEL],
} as const;
type Method = keyof typeof NEEDS;

/** Each fault, with who told the child so the first time. */
const faults = new Map<string, string>();
const types = new Map<number, Record<string, { type: number }>>();

const typeOf = (widgetId: number, childId: number): number | undefined => {
    let children = types.get(widgetId);
    if (!children) {
        children = childrenOf<{ type: number }>(filestore.widgetStore.decodeWidget(widgetId) as unknown as { type: number });
        types.set(widgetId, children);
    }
    return children[childId]?.type;
};

const check = (what: string, needs: readonly number[], widgetId: number, childId: number): void => {
    const type = typeOf(widgetId, childId);
    if (type === undefined || !needs.includes(type)) {
        const fault = `${what} for ${widgetId}:${childId}, ${type === undefined ? 'which is not there' : `of type ${type}`}`;
        if (!faults.has(fault)) {
            faults.set(fault, whoCalled());
        }
    }
};

/** From now on every packet about a child of an interface is held against the cache's own interface. */
export const watchWidgets = (): void => {
    faults.clear();
    const packets = OutboundPacketHandler.prototype;
    if (Object.hasOwn(packets, 'watched')) {
        return;
    }
    Object.defineProperty(packets, 'watched', { value: true });
    for (const [method, needs] of Object.entries(NEEDS) as [Method, readonly number[]][]) {
        const send = packets[method] as (...args: unknown[]) => void;
        Object.assign(packets, {
            [method](this: OutboundPacketHandler, widgetId: number, childId: number, ...rest: unknown[]) {
                check(method, needs, widgetId, childId);
                return send.call(this, widgetId, childId, ...rest);
            },
        });
    }
    const sendItems = packets.sendUpdateAllWidgetItems;
    packets.sendUpdateAllWidgetItems = function (widget, container) {
        check('sendUpdateAllWidgetItems', [ITEMS, ITEMS_AS_WORDS], widget.widgetId, widget.containerId);
        sendItems.call(this, widget, container);
    };
};

/** What was sent to a child that can make nothing of it, each once. */
export const widgetFaults = (): string[] => [...faults.keys()];

/** A scene fails for its faults, unless this is set to `line`: then they are but a line of its log. */
const HOW_LOUD = 'RUNEJS_WIDGET_FAULTS';

/** At a scene's end: its faults on one line of its log, "WIDGET FAULT: ...", to be looked for over all scenes, and a red scene, which says who told what. */
export const tellWidgetFaults = (): void => {
    if (!faults.size) {
        return;
    }
    process.stdout.write(`WIDGET FAULT: ${widgetFaults().join('; ')}\n`);
    if (process.env[HOW_LOUD] !== 'line') {
        const told = [...faults].map(([fault, who]) => `${fault}; told by ${who}`);
        throw new Error(
            `The server told children of interfaces what they cannot do, and the client leaves them as they were:\n${told.join('\n')}`,
        );
    }
};
