import type { Player } from '@engine/world/actor/player/player';
import type { ItemContainer } from '@engine/world/items/item-container';
import { logger } from '@runejs/common';
import { Subject, lastValueFrom } from 'rxjs';
import { filter, take } from 'rxjs/operators';

export type TabType =
    | 'combat'
    | 'skills'
    | 'quests'
    | 'inventory'
    | 'equipment'
    | 'prayers'
    | 'spells'
    | 'friends'
    | 'ignores'
    | 'logout'
    | 'emotes'
    | 'settings'
    | 'music';

export type GameInterfaceSlot = 'full' | 'screen' | 'chatbox' | 'tabarea';

/** The side tabs by the client's own numbers, as `defaultPlayerTabWidgets` fills them: the seventh is an empty place. */
export const tabIndex = {
    combat: 0,
    skills: 1,
    quests: 2,
    inventory: 3,
    equipment: 4,
    prayers: 5,
    spells: 6,
    friends: 8,
    ignores: 9,
    logout: 10,
    settings: 11,
    emotes: 12,
    music: 13,
};

export interface WidgetOptions {
    slot: GameInterfaceSlot;
    multi?: boolean;
    queued?: boolean;
    containerId?: number;
    container?: ItemContainer;
    fakeWidget?: number;
    metadata?: { [key: string]: any };
    doNotRegister?: boolean;
    /** The box of a level gained, under which a batch waits (QueueType.BATCH). */
    tellsOfALevel?: boolean;
}

export class Widget {
    public widgetId: number;
    public slot: GameInterfaceSlot;
    public multi: boolean = false;
    public queued: boolean = false;
    public containerId: number;
    public container: ItemContainer | null = null;
    public fakeWidget?: number;
    public metadata: { [key: string]: any };

    public constructor(interfaceId: number, options: WidgetOptions) {
        const { slot, multi, queued, containerId, container, fakeWidget, metadata } = options;

        this.widgetId = interfaceId;
        this.fakeWidget = fakeWidget;
        this.slot = slot;
        this.multi = multi || false;
        this.queued = queued || false;
        this.containerId = containerId || -1;
        this.container = container || null;
        this.metadata = { ...metadata };
    }
}

export interface WidgetClosedEvent {
    widget: Widget;
    widgetId?: number;
    data?: number;
}

/** Something put over the game view, told from another by itself. */
export interface ScreenCover {
    readonly widgetId: number;
}

/**
 * Control's a Player's Game Interface state.
 */
export class InterfaceState {
    public readonly tabs: { [key: string]: Widget | null };
    public readonly widgetSlots: { [key: string]: Widget | null };
    /** The last level's box, open or gone. */
    private levelBox: Widget | null = null;
    private readsOn = false;
    public readonly closed: Subject<WidgetClosedEvent> = new Subject<WidgetClosedEvent>();
    private readonly player: Player;
    /** What the place the player is in shows over the game view: a run's count, the Wilderness level. */
    private placeOverlay: number | null;
    /** What a scene draws over the game view, over the place's own: a cracked lens. */
    private picture: number | null;
    /** What lies over them all for a while: a fade, or darkness. */
    private screenCover: ScreenCover | null;
    private _chatOverlayWidget: number | null;
    /**
     * Whether the client is showing a chat dialogue (a level-up box), which it keeps in a slot of its own that
     * closing all widgets leaves alone. It goes away only when the player continues it or the server clears it.
     */
    private chatDialogueShown = false;
    /** Whether the client has the chat overlay now: it is kept off while a dialogue has the chat area. */
    private chatOverlayShown = false;
    private fillChatOverlay: (() => void) | null = null;

    public constructor(player: Player) {
        this.tabs = {
            combat: null,
            skills: null,
            quests: null,
            inventory: null,
            equipment: null,
            prayers: null,
            spells: null,
            friends: null,
            ignores: null,
            logout: null,
            emotes: null,
            settings: null,
            music: null,
        };

        this.widgetSlots = {};
        this.placeOverlay = null;
        this.picture = null;
        this.screenCover = null;
        this._chatOverlayWidget = null;
        this.clearSlots();

        this.player = player;
    }

    /**
     * Keeps a widget in the chat area under any dialogue. `fill` sends what it says: the client loads the widget afresh,
     * with the cache's own text, each time it gets it back from under a dialogue, so it is called after every showing.
     */
    public openChatOverlayWidget(widgetId: number, fill: (() => void) | null = null): void {
        this._chatOverlayWidget = widgetId;
        this.fillChatOverlay = fill;
        this.chatOverlayShown = false;
        this.showChatOverlay();
    }

    public closeChatOverlayWidget(): void {
        this._chatOverlayWidget = null;
        this.showChatOverlay();
    }

    /**
     * Takes a chat dialogue that waits for nothing off the client, a level-up message say, on the player's "Click here to
     * continue"; what they were doing goes on.
     */
    public dismissChatDialogue(): void {
        if (this.widgetSlots.chatbox?.multi) {
            this.widgetSlots.chatbox = null;
        }
        this.clearChatDialogue();
        this.showChatOverlay();
    }

    /**
     * Has the chat overlay on the client when nothing else has the chat area, and off it otherwise. The client draws a
     * dialogue over the overlay, but its rewritten mouse handling (0f74b6e9, 2021) gives the clicks to the overlay under
     * it: with both up, "Click here to continue" does nothing.
     */
    private showChatOverlay(): void {
        const wanted = this._chatOverlayWidget !== null && !this.widgetSlots.chatbox;
        if (wanted === this.chatOverlayShown) {
            return;
        }
        this.chatOverlayShown = wanted;
        this.player.outgoingPackets.showChatDialogue(wanted ? this._chatOverlayWidget! : -1);
        if (wanted) {
            this.fillChatOverlay?.();
        }
    }

    /** Shows a place's overlay over the game view. The client has room for one: under a cover it waits its turn. */
    public openScreenOverlayWidget(widgetId: number): void {
        this.setOverlay(() => (this.placeOverlay = widgetId));
    }

    /** Takes a place's overlay away, if it is the one there: the place the player went to may have shown its own. */
    public closeScreenOverlayWidget(widgetId: number): void {
        if (this.placeOverlay === widgetId) {
            this.setOverlay(() => (this.placeOverlay = null));
        }
    }

    /** Draws a scene's picture over the game view, in the place's overlay's stead, or with null takes it away. */
    public showPicture(widgetId: number | null): void {
        this.setOverlay(() => (this.picture = widgetId));
    }

    /**
     * Covers the game view and what else is over it, for a fade or darkness. `fill` puts into the widget what the cache's own lacks, and
     * is called before it is shown: the client starts its animations from the beginning as it shows it, the one there already too.
     */
    public coverScreen(widgetId: number, fill?: () => void): ScreenCover {
        const cover = { widgetId };
        if (fill) {
            this.screenCover = cover;
            fill();
            this.player.outgoingPackets.showScreenOverlayWidget(widgetId);
        } else {
            this.setOverlay(() => (this.screenCover = cover));
        }
        return cover;
    }

    /** Whether a cover is still the one over the game view. */
    public isCoveredBy(cover: ScreenCover): boolean {
        return this.screenCover === cover;
    }

    /** Takes the cover off, and the place's overlay is back. */
    public uncoverScreen(): void {
        this.setOverlay(() => (this.screenCover = null));
    }

    private setOverlay(change: () => void): void {
        const before = this.screenOverlayWidget;
        change();
        if (this.screenOverlayWidget !== before) {
            this.player.outgoingPackets.showScreenOverlayWidget(this.screenOverlayWidget ?? -1);
        }
    }

    public async widgetClosed(slot: GameInterfaceSlot): Promise<WidgetClosedEvent> {
        return await lastValueFrom(
            this.closed
                .asObservable()
                .pipe(filter(event => event.widget.slot === slot))
                .pipe(take(1)),
        );
    }

    /**
     * Has the server take a window for closed and tells whoever waits for that, with what was clicked. A dialogue goes from the client too; any
     * other window stays on its screen until another takes its place: {@link closeAllSlots} takes that away as well.
     */
    public closeWidget(slot: GameInterfaceSlot, widgetId?: number, data?: number): void {
        let widget: Widget | null = null;

        if (slot) {
            widget = this.widgetSlots[slot];
        } else {
            if (!widgetId) {
                throw new Error('Invalid widget close request: no slot or widgetId provided');
            }

            widget = this.findWidget(widgetId);
        }

        if (!widget) {
            return;
        }

        this.closed.next({ widget, widgetId, data });
        this.widgetSlots[widget.slot] = null;
        if (widget.slot === 'chatbox' && widget.multi) {
            this.clearChatDialogue();
        }
        this.showChatOverlay();
        this.player.interrupt('interface');
    }

    /**
     * Takes a chat dialogue off the client, which nothing else would: the server forgetting the widget leaves it on
     * screen, where it takes the clicks meant for the next conversation.
     */
    private clearChatDialogue(): void {
        if (this.chatDialogueShown) {
            this.chatDialogueShown = false;
            this.player.outgoingPackets.showChatDialogue(-1);
        }
    }

    /** Whether the player is being told of a level gained: its box stands, or what the level opens is being read after it. */
    public get tellsOfALevel(): boolean {
        return this.readsOn || (this.levelBox !== null && this.widgetSlots.chatbox === this.levelBox);
    }

    /**
     * Has the player read on after a level's box, on their "Click here to continue": it goes, and `read` tells what the level opens. Their
     * batch goes on once all is read, and ends if they turn to something else before that.
     */
    public async readOnAfterALevel(read: () => Promise<boolean>): Promise<void> {
        this.readsOn = true;
        this.dismissChatDialogue();
        let isHeard = false;
        try {
            isHeard = await read();
        } finally {
            this.readsOn = false;
        }
        if (!isHeard) {
            this.player.interrupt('interface');
        }
    }

    public openWidget(widgetId: number, options: WidgetOptions): Widget {
        // if(this.widgetOpen(options.slot, widgetId)) {
        //     return;
        // }

        const widget = new Widget(widgetId, options);

        if (widget.queued) {
            // @TODO queued widgets
        }

        if (widget.slot === 'full' || !widget.multi) {
            this.clearSlots();
        }

        if (!options.doNotRegister) {
            this.widgetSlots[widget.slot] = widget;
        }
        if (options.tellsOfALevel) {
            this.levelBox = widget;
        }
        this.showChatOverlay();
        this.showWidget(widget);
        this.player.interrupt('interface');
        return widget;
    }

    public setTab(type: TabType, widget: Widget | number | null): void {
        if (widget && typeof widget === 'number') {
            // Create a new tab interface instance

            let container: ItemContainer | undefined;
            if (type === 'inventory') {
                container = this.player.inventory;
            } else if (type === 'equipment') {
                container = this.player.equipment;
            }

            widget = new Widget(widget, {
                slot: 'tabarea',
                multi: true,
                container,
            });
        }

        widget = (widget as Widget) || null;

        this.tabs[type] = widget;
        this.player.setSidebarWidget(tabIndex[type], widget === null ? null : widget.widgetId);
    }

    public getTab(type: TabType): Widget | null {
        return this.tabs[type] || null;
    }

    public findWidget(widgetId: number): Widget | null {
        const slots: GameInterfaceSlot[] = Object.keys(this.widgetSlots) as GameInterfaceSlot[];
        let widget: Widget | null = null;
        slots.forEach(slot => {
            if (this.widgetSlots[slot]?.widgetId === widgetId) {
                widget = this.widgetSlots[slot];
            }
        });
        return widget || null;
    }

    /** Whether a window is on the client: open in a slot, in the chat area under the dialogues, or over the game view. */
    public isOnScreen(widgetId: number): boolean {
        return this.findWidget(widgetId) !== null || this._chatOverlayWidget === widgetId || this.screenOverlayWidget === widgetId;
    }

    public widgetOpen(slot?: GameInterfaceSlot, widgetId?: number): boolean {
        if (!slot) {
            const slots: GameInterfaceSlot[] = Object.keys(this.widgetSlots) as GameInterfaceSlot[];
            return slots.some(s => this.getWidget(s) !== null);
        }

        if (widgetId === undefined) {
            return this.getWidget(slot) !== null;
        } else {
            return this.getWidget(slot)?.widgetId === widgetId;
        }
    }

    public getWidget(slot: GameInterfaceSlot): Widget | null {
        return this.widgetSlots[slot] || null;
    }

    /**
     * Whether a modal widget is currently open.
     *
     * Only the `full` and `screen` slots block interaction; `chatbox` dialogues and
     * the `tabarea` do not.
     */
    public hasModalOpen(): boolean {
        return this.widgetOpen('full') || this.widgetOpen('screen');
    }

    /** Whether anything is open, in any of the places an interface can have. */
    public hasAnyOpen(): boolean {
        return Object.values(this.widgetSlots).some(widget => widget !== null && widget !== undefined);
    }

    public closeAllSlots(): void {
        this.closedByClient();
        this.player.outgoingPackets.closeActiveWidgets();
    }

    /**
     * The client closed every interface itself and says so. It is not told to close them: it may have opened its own
     * Report Abuse form meanwhile, which the answer would close.
     */
    public closedByClient(): void {
        const slots: GameInterfaceSlot[] = Object.keys(this.widgetSlots) as GameInterfaceSlot[];
        slots.forEach(slot => this.closeWidget(slot));
    }

    private showWidget(widget: Widget): void {
        const { outgoingPackets: packets } = this.player;
        const { widgetId, containerId, slot, multi } = widget;

        if (slot === 'full' || !multi) {
            this.closeOthers(slot);
        }

        if (slot === 'full' && containerId !== undefined) {
            packets.showFullscreenWidget(widgetId, containerId);
        } else if (slot === 'screen') {
            const tabWidget = this.getWidget('tabarea');
            if (multi && tabWidget) {
                packets.showScreenAndTabWidgets(widgetId, tabWidget.widgetId);
            } else {
                packets.showStandaloneScreenWidget(widgetId);
            }
        } else if (slot === 'chatbox') {
            if (multi) {
                // Dialogue Widget
                packets.showChatDialogue(widgetId);
                this.chatDialogueShown = true;
            } else {
                // Chatbox Widget
                this.clearChatDialogue();
                packets.showChatboxWidget(widgetId);
            }
        } else if (slot === 'tabarea') {
            if (!multi) {
                // Over the side tabs alone, with no screen beside it
                packets.showTabWidget(widgetId);
                return;
            }
            const screenWidget = this.getWidget('screen');
            if (!screenWidget) {
                logger.error(`Tried to open tab widget ${widgetId} without a screen widget open`);
                return;
            }
            packets.showScreenAndTabWidgets(screenWidget.widgetId, widgetId);
        }
    }

    private closeOthers(openSlot: GameInterfaceSlot): void {
        const slots: GameInterfaceSlot[] = Object.keys(this.widgetSlots).filter(slot => slot !== openSlot) as GameInterfaceSlot[];
        slots.forEach(slot => this.closeWidget(slot));
    }

    private clearSlots(): void {
        if (this.widgetSlots.chatbox?.multi) {
            this.clearChatDialogue();
        }
        this.widgetSlots.full = null;
        this.widgetSlots.screen = null;
        this.widgetSlots.chatbox = null;
        this.widgetSlots.tabarea = null;
    }

    public get fullScreenWidget(): Widget | null {
        return this.widgetSlots.full || null;
    }

    public get screenWidget(): Widget | null {
        return this.widgetSlots.screen || null;
    }

    public get chatboxWidget(): Widget | null {
        return this.widgetSlots.chatbox || null;
    }

    public get tabareaWidget(): Widget | null {
        return this.widgetSlots.tabarea || null;
    }

    public get screenOverlayWidget(): number | null {
        return this.screenCover?.widgetId ?? this.picture ?? this.placeOverlay;
    }
}
