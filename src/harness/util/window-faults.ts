import { widgets } from '@engine/config/config-handler';
import { InterfaceState } from '@engine/interface/interface-state';
import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Look } from '../player';
import { whoCalled } from './who-called';

/**
 * Whether the server and the client agree on what windows are open. `closeWidget` tells the client nothing but for a dialogue, so the server
 * can take a window for closed that stands on the player's screen, "Are you sure you want to destroy this object?" after Yes and No alike; or
 * for open what the client has shut. Neither fails a scene that asks the server alone.
 *
 * The client is asked only in the tick the server shuts one, in the tick after any change, and at a scene's end. A window that is gone from
 * the client a tick later was in the way of nobody, if the server took it away in its own tick. If the scene did, with its closeAllSlots
 * between two ticks, or the player's next click, then it stood there until they did, and is counted. But not when what shut it, a
 * conversation read to its end by a click, had already told the client to clear its screen: that is on its way, and the next click
 * takes nothing away.
 */
type Place = 'fullscreen' | 'screen' | 'tabarea' | 'chatbox' | 'dialogue' | 'overlay';
export type Windows = Record<Place, number | null>;

const STILL_FOR = 1;
/** What the player has just clicked shut is gone from their client a little before the server hears of it: so long it may be missing. */
const LOST_FOR = 2;

/** What the server takes for open. */
export const serverWindows = (state: InterfaceState): Windows => {
    const { full, screen, tabarea, chatbox } = state.widgetSlots;
    const underDialogue = state['chatOverlayShown'] ? state['_chatOverlayWidget'] : null;
    return {
        fullscreen: full?.widgetId ?? null,
        screen: screen?.widgetId ?? null,
        tabarea: tabarea?.widgetId ?? null,
        // The client has a dialogue in a place of its own, over the chatbox
        chatbox: chatbox && !chatbox.multi ? chatbox.widgetId : null,
        dialogue: chatbox?.multi ? chatbox.widgetId : underDialogue,
        overlay: state.screenOverlayWidget,
    };
};

/** What the client shows. */
export const clientWindows = ({ fullscreen, screen, tabArea, chatbox, dialogue, walkable }: Look['interfaces']): Windows => ({
    fullscreen,
    screen,
    tabarea: tabArea,
    chatbox,
    dialogue,
    overlay: walkable,
});

/** Shown with the server's knowledge and not in its books: the form the client opens by itself, and the welcome screen (Player.init). */
const unregistered = (id: number): boolean => id === widgets.reportAbuse || id === widgets.welcomeScreen;

/** What stands on the client that the server has not, and what the server has that the client does not show. */
export const compareWindows = (server: Windows, client: Windows): { left: string[]; lost: string[] } => {
    const left: string[] = [];
    const lost: string[] = [];
    for (const place of Object.keys(server) as Place[]) {
        const [theirs, ours] = [client[place], server[place]];
        if (theirs === ours) {
            continue;
        }
        if (theirs !== null && !unregistered(theirs)) {
            left.push(`${theirs} in ${place}`);
        }
        if (ours !== null) {
            lost.push(`${ours} in ${place}`);
        }
    }
    return { left, lost };
};

const left = new Set<string>();
const lost = new Set<string>();
/** Windows a scene knows to stay on the client for a reason, "215 in chatbox". */
const meant = new Set<string>();

/** Who last opened and who last shut each interface, by its number. */
const opened = new Map<string, string>();
const shut = new Map<string, string>();
/** What the server last put in each of its places, for a window on the client that it never opened by that number. */
const lastPut = new Map<string, string>();

/** A window that is left on the client on purpose, as the game leaves it: this scene is not to fail for it. */
export const leftOnPurpose = (window: string): void => void meant.add(window);

const openIn = (state: InterfaceState): Set<string> =>
    new Set(Object.values(state.widgetSlots).flatMap(widget => (widget ? [String(widget.widgetId)] : [])));

/** Writes down who opens and who shuts what, from the server's own books. */
const watchTheBooks = (): void => {
    const books = InterfaceState.prototype;
    const { openWidget, closeWidget } = books;
    const seen = <Result>(state: InterfaceState, change: () => Result): Result => {
        const before = openIn(state);
        const result = change();
        const after = openIn(state);
        [...before].filter(id => !after.has(id)).forEach(id => shut.set(id, whoCalled()));
        return result;
    };
    books.openWidget = function (widgetId, options) {
        const who = whoCalled();
        opened.set(String(widgetId), who);
        lastPut.set(options.slot, `${widgetId} by ${who}`);
        return seen(this, () => openWidget.call(this, widgetId, options));
    };
    books.closeWidget = function (slot, widgetId, data) {
        seen(this, () => closeWidget.call(this, slot, widgetId, data));
    };
    const packets = OutboundPacketHandler.prototype;
    const { showScreenOverlayWidget } = packets;
    let over: string | null = null;
    packets.showScreenOverlayWidget = function (widgetId) {
        if (over !== null) {
            shut.set(over, whoCalled());
        }
        over = widgetId === -1 ? null : String(widgetId);
        if (over !== null) {
            opened.set(over, whoCalled());
        }
        showScreenOverlayWidget.call(this, widgetId);
    };
};

/** "215 in chatbox: opened by ..., shut by ...", as far as the server knows. */
const withWho = (window: string): string => {
    const [id, , place] = window.split(' ');
    if (!opened.has(id)) {
        const slot = { fullscreen: 'full', dialogue: 'chatbox' }[place] ?? place;
        return `${window}: never opened by the server under that number; what it last put there: ${lastPut.get(slot) ?? 'nothing'}`;
    }
    return `${window}: opened by ${opened.get(id)}, shut by ${shut.get(id) ?? 'nobody, as the server has it'}`;
};

/** The players whose windows were all taken away since the last tick, and not by the world's own work in one. */
const clearedBetweenTicks = new Set<OutboundPacketHandler>();
let inTick = false;

/** The world's tick, told from what a scene or a click does between two. */
export const asTheWorldsTick = async (tick: () => Promise<void>): Promise<void> => {
    inTick = true;
    try {
        await tick();
    } finally {
        inTick = false;
    }
};

/** From now on the windows of this scene are counted. */
export const watchWindows = (): void => {
    [left, lost, meant, opened, shut, lastPut, clearedBetweenTicks].forEach(kept => kept.clear());
    const packets = OutboundPacketHandler.prototype;
    if (Object.hasOwn(packets, 'windowsWatched')) {
        return;
    }
    Object.defineProperty(packets, 'windowsWatched', { value: true });
    const { closeActiveWidgets } = packets;
    packets.closeActiveWidgets = function () {
        if (!inTick) {
            clearedBetweenTicks.add(this);
        }
        closeActiveWidgets.call(this);
    };
    watchTheBooks();
};

/** What was left and what was lost, each once. */
export const windowFaults = (): { left: string[]; lost: string[] } => ({
    left: [...left].filter(window => !meant.has(window)),
    lost: [...lost],
});

/** The packets that open a window or shut one: 180 shuts all, 185 a dialogue, 56 an overlay, the others open one. */
const OF_WINDOWS = new Set([56, 84, 118, 180, 185, 195, 208, 237]);

/** Whether the server has still to send the client something of its windows, as when a blow or a click shuts one after the tick's post has gone. */
const hasToTell = (state: InterfaceState): boolean => {
    const unsent: Buffer[] = state['player'].outgoingPackets['packetQueue'] ?? [];
    return unsent.some(([opcode]) => OF_WINDOWS.has(opcode));
};

const shutOne = (before: Windows | null, now: Windows): boolean =>
    !!before && (Object.keys(now) as Place[]).some(place => before[place] !== null && now[place] === null);

/** Watches one player's windows, tick by tick. */
export class WindowWatch {
    private before: Windows | null = null;
    private still = 0;
    private standing: string[] = [];
    private missing: string[] = [];

    /** @param shows asks the client what it shows; null from one that is not in the game, or gone */
    public constructor(private readonly shows: () => Promise<Windows | null>) {}

    /** After every tick, when the client has read all the server sent in it. `state` is null while the player is not in the world. */
    public async afterTick(state: InterfaceState | null): Promise<void> {
        const cleared = state && clearedBetweenTicks.delete(state['player'].outgoingPackets);
        const now = state && serverWindows(state);
        if (now && hasToTell(state)) {
            // The client cannot know yet, though the server's books be as before: opened and shut between two looks
            this.before = now;
            this.still = 0;
            this.standing = [];
            this.missing = [];
            return;
        }
        if (!now || !this.isAsBefore(now)) {
            const isShut = now && shutOne(this.before, now);
            this.before = now;
            this.still = 0;
            // An overlay and a dialogue are not what a clearing of the screen takes away
            this.standing =
                isShut && !cleared ? (await this.compare(now)).left.filter(window => !/ in (overlay|dialogue)$/.test(window)) : [];
            this.missing = [];
            return;
        }
        this.still++;
        if (this.still === STILL_FOR) {
            const found = await this.compare(now);
            [...found.left, ...(cleared ? this.standing : [])].forEach(window => left.add(window));
            this.missing = found.lost;
        } else if (this.still === STILL_FOR + LOST_FOR && this.missing.length) {
            const { lost: missing } = await this.compare(now);
            missing.filter(window => this.missing.includes(window)).forEach(window => lost.add(window));
        }
    }

    /**
     * At the scene's end, for what no change of the server's told of. Of what changed in the last tick, or by the scene since, the client
     * need not have heard yet.
     */
    public async atTheEnd(state: InterfaceState | null): Promise<void> {
        const now = state && serverWindows(state);
        if (now && !hasToTell(state) && this.still >= STILL_FOR && this.isAsBefore(now)) {
            (await this.compare(now)).left.forEach(window => left.add(window));
        }
    }

    private isAsBefore(now: Windows): boolean {
        return JSON.stringify(now) === JSON.stringify(this.before);
    }

    private async compare(server: Windows): Promise<{ left: string[]; lost: string[] }> {
        const client = await this.shows();
        return client ? compareWindows(server, client) : { left: [], lost: [] };
    }
}

/** A scene fails for its windows, unless this is set to `line`: then they are but lines of its log. */
const HOW_LOUD = 'RUNEJS_WINDOW_FAULTS';

/**
 * At a scene's end: "WINDOW LEFT: 94 in chatbox" and "WINDOW LOST: ...", a line each in its log, and a red scene, which says of each who
 * opened it and who shut it.
 */
export const tellWindowFaults = (): void => {
    const { left: stands, lost: missing } = windowFaults();
    if (stands.length) {
        process.stdout.write(`WINDOW LEFT: ${stands.join('; ')}\n`);
    }
    if (missing.length) {
        process.stdout.write(`WINDOW LOST: ${missing.join('; ')}\n`);
    }
    if ((stands.length || missing.length) && process.env[HOW_LOUD] !== 'line') {
        throw new Error(
            [
                'The server and the client do not have the same windows open.',
                ...stands.map(window => `WINDOW LEFT on the client, and shut on the server: ${withWho(window)}`),
                ...missing.map(window => `WINDOW LOST from the client, and open on the server: ${withWho(window)}`),
            ].join('\n'),
        );
    }
};
