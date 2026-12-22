import { resolve } from 'path';
import type { ClientProcess } from './client/client-process';

export interface Position {
    x: number;
    y: number;
}

export interface InventoryItem {
    ref: string;
    slot: number;
    id: number;
    name: string | null;
    amount: number;
}

export interface SkillView {
    level: number;
    baseLevel: number;
    xp: number;
}

export interface EntityView {
    ref: string;
    type: 'npc' | 'player' | 'object';
    id?: number | null;
    index?: number;
    name: string | null;
    at: Position;
    options: string[];
    animation?: number | null;
    /** What an NPC is saying overhead, while the line is still up */
    chat?: string | null;
    /** An actor's health bar, known to the client only once it has seen the actor hit */
    hitpoints?: { current: number; max: number } | null;
    /** Whom the actor has been told to face, held by the client until cleared */
    facing?: { type: 'npc' | 'player'; index: number } | null;
    placement?: string;
}

export interface GroundItemView {
    ref: string;
    type: 'ground';
    id: number;
    name: string | null;
    amount: number;
    at: Position;
}

export interface ChatLine {
    type: number;
    name: string | null;
    text: string;
}

export interface Look {
    status: number;
    self: {
        position: Position;
        level: number;
        animation: number | null;
        name: string | null;
        facing: { type: 'npc' | 'player'; index: number } | null;
        /** The prayer icon over the player's head, or null for none */
        headIcon: number | null;
    };
    inventory: InventoryItem[];
    skills: Record<string, SkillView>;
    entities: EntityView[];
    groundItems: GroundItemView[];
    interfaces: {
        screen: number | null;
        tabArea: number | null;
        chatbox: number | null;
        fullscreen: number | null;
        dialogue: number | null;
        /** The walkable overlay over the game view, such as a fade */
        walkable: number | null;
        currentTab: number;
        tabs: number[];
    };
    chat: ChatLine[];
}

export interface MenuRow {
    row: number;
    option: string;
    target: string;
    text: string;
    actionType: number;
}

export interface ScrollResult {
    /** Each scrollable layer moved, with its new position. */
    scrolled: Array<{ layer: string; scrollY: number; scrollableHeight: number; height: number }>;
    /** The widget as `interfaces()` reports it, after scrolling. */
    widget: WidgetView;
}

export interface Menu {
    screen: Position;
    /**
     * The options the client offers for the entity that was asked about.
     */
    options: string[];
    /**
     * Every row of the menu at that point on screen, top first.
     */
    menu: MenuRow[];
}

export interface MenuPick extends Menu {
    /** The row chosen. */
    clicked: MenuRow;
}

export interface AnimationView {
    id: number;
    exists: boolean;
    frameCount: number;
    frameLengths: number[];
    /** Client cycles of 20 ms, summed over the frames. */
    cycles: number;
    /** The same in server ticks of 600 ms. */
    ticks: number;
}

/**
 * A projectile as the client holds it (a client with the `projectiles` command): where it is now, in fractional
 * world tiles (a tile's centre is its number + 0.5), and its height in the client's units.
 */
export interface ProjectileView {
    /** The same projectile from one call to the next. */
    ref: number;
    graphic: number;
    /** What it follows: an NPC's index + 1, minus a player's index + 1, 0 for a tile. */
    lockOn: number;
    launched: boolean;
    cyclesLeft: number;
    x: number;
    y: number;
    height: number;
    startX: number;
    startY: number;
}

export type CameraTurn = 'left' | 'right' | 'up' | 'down';

export interface CameraTile {
    x: number;
    y: number;
    level: number;
    localX: number;
    localY: number;
    heightAboveFloor: number;
}

export interface CutsceneCameraView {
    active: boolean;
    position: CameraTile & { fineX: number; fineY: number };
    yaw: number;
    pitch: number;
    moveTo: CameraTile;
    lookAt: CameraTile;
    shake: { channel: string; jitter: number; amplitude: number; frequency: number }[];
    region: { baseX: number; baseY: number; size: number };
}

export interface CameraView {
    yaw: number;
    pitch: number;
    loops: number;
}

export interface BlitTrace {
    blits: number;
    /** Blits of a whole-frame menu's own buffer: one per frame while one is open. */
    menuBlits: number;
    menuDrops: number;
    droppedPixels: number;
}

export interface Click extends Menu {
    clicked: MenuRow;
}

export interface WidgetView {
    ref: string;
    id: number;
    index: number;
    parent: number;
    type: string;
    x: number;
    y: number;
    width: number;
    height: number;
    /** Inside its parents' bounds and not hidden: somewhere the mouse can reach. */
    visible: boolean;
    hidden?: boolean;
    text?: string;
    /** The text's colour as six hex digits. */
    color?: string;
    /** How wide the client draws the text, in its font; wider than `width` means the client clips it. */
    textWidth?: number;
    /** Inside its bounds but in a layer the client only shows while the mouse is over it. */
    hoverOnly?: boolean;
    option?: string;
    buttonType?: number;
    contentType?: number;
    itemId?: number;
    items?: InventoryItem[];
    scrollY?: number;
    scrollableHeight?: number;
}

export type InterfaceArea = 'fullscreen' | 'screen' | 'walkable' | 'tabArea' | 'dialogue' | 'chatbox';

export interface Interfaces {
    interfaces: Look['interfaces'];
    widgets: Partial<Record<InterfaceArea, WidgetView[]>>;
}

export interface TabOpened {
    tab: number;
    screen: Position;
}

export interface MapEntry {
    glyph: string;
    ref: string;
    name: string | null;
    at: Position;
    options: string[];
    /** The player could stand on the tile or right next to it without opening anything. */
    reachable: boolean;
}

export interface WorldMap {
    self: Position;
    level: number;
    radius: number;
    /** Two lines labelling the columns: the last two digits of every fifth x, and their ticks. */
    xRuler: string[];
    /** One line per row, north first, each prefixed with its y coordinate. */
    lines: string[];
    legend: MapEntry[];
    reachableTiles: number;
    key: string;
}

export interface WalkResult {
    requested: Position;
    from: Position;
    targetReachable: boolean;
    /** Whether a walk was sent; false when already standing on the tile or no route at all exists. */
    sent: boolean;
    destination: Position | null;
    exact: boolean;
    /** The closed door or gate nearest the target that the player can get to, when the target is out of reach. */
    blockedBy?: { ref: string; name: string; at: Position; tilesFromTarget: number } | null;
}

/** A note for the soundbank probe: a program on a channel (channel 9 plays drum kits) and a key. */
export interface SoundbankNote {
    channel: number;
    program: number;
    key: number;
}

export interface ClientMusic {
    /** The song the server last asked for (-1 for none): the client plays it unless a jingle is playing. */
    song: number;
    /** The jingle playing over it, or -1. */
    jingle: number;
    jingleMsLeft: number;
    volume: number;
    /** Whether the client has a music player: only with a music recording, for a headless client. */
    playerStarted: boolean;
    /** Starting the player: off, waiting (for the soundbank to be known), starting, started. */
    playerState: 'off' | 'waiting' | 'starting' | 'started';
    /** Whether the update server has the soundbank's archive (13): -1 not known yet, 0 no, 1 yes. */
    soundbankArchive: number;
    playing: boolean;
    recording: string | null;
    /** Where the game's soundbank came from, when the client plays through it; null for the system's receiver. */
    soundbank: string | null;
    /** General MIDI programs the soundbank lacks and the ones played instead, as "from=to". */
    standIns: string[];
    /** The last song (archive 6) or jingle (archive 11) the player loaded, as the client's cache gave it. */
    loaded: { archive: number; group: number; bytes: number; crc: number; loop: boolean } | null;
}

/**
 * What a player can do: look, read a menu, click. Served entirely by the client process, which has no access to
 * the server beyond the game connection itself.
 */
export class PlayerChannel {
    public constructor(private readonly client: ClientProcess) {}

    /**
     * What the client's music system holds: the song and jingle it was told to play, whether its player is up and
     * playing, and the last song or jingle it loaded from its cache.
     */
    public async music(): Promise<ClientMusic> {
        const status = await this.client.call<{ music: ClientMusic }>('status');
        return status.music;
    }

    /**
     * Single notes played through the soundbank the client's music uses, each alone at velocity 100, with every repair
     * the client made to it: each note's RMS over its first 0.3 s. Needs a client playing a game soundbank.
     */
    public async soundbankProbe(notes: SoundbankNote[]): Promise<Array<SoundbankNote & { rms: number }>> {
        const answer = await this.client.call<{ notes: Array<SoundbankNote & { rms: number }> }>('soundbank_probe', { notes });
        return answer.notes;
    }

    /**
     * A snapshot of everything the client currently models, out to `radius` tiles for scene entities.
     */
    /** Every projectile the client holds now: what a scene samples loop by loop to follow a flight. */
    public async projectiles(): Promise<ProjectileView[]> {
        return (await this.client.call<{ projectiles: ProjectileView[] }>('projectiles', {})).projectiles;
    }

    public look(radius?: number): Promise<Look> {
        return this.client.call<Look>('look', radius === undefined ? {} : { radius });
    }

    /**
     * The menu the client offers for an entity, found by pointing the mouse at it and rendering a frame.
     */
    public menuFor(entity: string): Promise<Menu> {
        return this.client.call<Menu>('menu', { entity });
    }

    /**
     * Opens the entity's right-click menu as a right click would, and leaves it open (the client opens it on its next
     * loop iteration).
     */
    public openMenu(entity: string): Promise<Menu> {
        return this.client.call<Menu>('open_menu', { entity });
    }

    /**
     * What the fixed frame's blits did since the last call (the first call starts counting), after drawing `frames`
     * more frames (a headless client draws only when asked): `menuDrops` is the number
     * of frames in which a menu opened over the whole frame was missing from part of the window until its own blit put
     * it there, which a player sees as flicker.
     */
    public blitTrace(frames = 0): Promise<BlitTrace> {
        return this.client.call<BlitTrace>('blit_trace', { frames });
    }

    /**
     * Chooses `option` from the entity's menu, or its first option when none is named, as a left click would.
     * Rejects if the option is not offered, naming what was.
     */
    public click(entity: string, option?: string): Promise<Click> {
        return this.client.call<Click>('click', option === undefined ? { entity } : { entity, option });
    }

    /**
     * Scrolls as the client's own scroll bar does. Given `to`, `entity` must be a scrollable layer and is scrolled
     * there (clamped). Without it, every scrollable layer around the widget is scrolled just far enough that the
     * widget is wholly in view: a spell below the fold of the spellbook, a line far down a long interface.
     */
    public scroll(entity: string, to?: number): Promise<ScrollResult> {
        return this.client.call<ScrollResult>('scroll', to === undefined ? { entity } : { entity, to });
    }

    /**
     * The menu the client offers with the mouse at a screen position, whatever is under it: for finding where
     * something can be clicked when pointing at it by its place fails.
     */
    public menuAt(x: number, y: number): Promise<Menu> {
        return this.client.call<Menu>('menu_at', { x, y });
    }

    /**
     * Right-clicks a screen position and chooses a row of the menu there, as a player would: by its option
     * ("Offer 5"; a hyphen matches a space, so "Offer-5" works too), its whole line ("Offer 5 Coins"), or its
     * place from the top of the menu (0 is the left-click default). Rejects, naming the menu, when the option is
     * not offered. Find the position with `menuAt`. (Wrapper drafted by rune-js-gpu-render with the command.)
     */
    public menuPick(x: number, y: number, option: string | number): Promise<MenuPick> {
        return this.client.call<MenuPick>('menu_pick', { x, y, option });
    }

    /**
     * A left click at a screen position, as the mouse makes one: the client does whatever the top row of its menu
     * there is (for a chatbox line, a trade request's "Accept trade"). Find the position with `menuAt`.
     */
    public async press(x: number, y: number): Promise<void> {
        await this.client.call('press', { x, y });
    }

    /**
     * Every widget of every open interface, laid out where the client draws it, with its text. This is how a
     * dialogue, a quest journal or a side tab is read, and where `widget:<id>` references come from.
     */
    public interfaces(): Promise<Interfaces> {
        return this.client.call<Interfaces>('interface');
    }

    /**
     * The scene around the player as text, from the client's own collision map: walls, doors and gates, actors,
     * items, and which tiles can be reached on foot from where the player stands.
     */
    public map(radius?: number): Promise<WorldMap> {
        return this.client.call<WorldMap>('map', radius === undefined ? {} : { radius });
    }

    /**
     * Walks to a tile by the client's own pathfinder, as a click on that tile would, at any distance within the
     * loaded scene. An unreachable target is answered with the nearest tile the route can end on and the closed door
     * or gate to open next.
     */
    public walkTo(x: number, y: number): Promise<WalkResult> {
        return this.client.call<WalkResult>('walk_to', { x, y });
    }

    /**
     * Opens a side tab by clicking its button. The tabs are numbered as the client numbers them: 3 is the
     * inventory, 2 the quest list.
     */
    public openTab(tab: number): Promise<TabOpened> {
        return this.client.call<TabOpened>('tab', { tab });
    }

    /**
     * Walks to a tile by clicking it, which requires "Walk here" to be the tile's default option.
     */
    public clickTile(x: number, y: number): Promise<Click> {
        return this.client.call<Click>('click_tile', { x, y });
    }

    /**
     * Walks to a tile by clicking it on the minimap, for distances the viewport cannot show. The tile must be within
     * the minimap's reach, roughly eighteen tiles.
     */
    public clickMinimap(x: number, y: number): Promise<{ screen: Position; target: Position }> {
        return this.client.call('click_minimap', { x, y });
    }

    /**
     * Says something in public chat by typing it and pressing Enter. Text starting with "::" is a command, as it
     * would be for a person; the server decides whether this account may run it.
     */
    public say(text: string): Promise<{ said: string }> {
        return this.client.call('say', { text });
    }

    /**
     * Turns the camera by holding an arrow key for a number of client loops, as a person would. The client's view
     * reaches only a few tiles south of the player until it is turned, and the menu can only be read for what the
     * view shows.
     */
    public camera(turn: CameraTurn, loops?: number): Promise<CameraView> {
        return this.client.call<CameraView>('camera', loops === undefined ? { turn } : { turn, loops });
    }

    /**
     * What the client's cache says about an animation sequence: whether it exists and how long it runs. A player
     * cannot see this directly, but it is the client's own data, and it is what makes an animation observation
     * checkable against the cadence the server sends it at.
     */
    public animation(id: number): Promise<AnimationView> {
        return this.client.call<AnimationView>('animation', { id });
    }

    /**
     * What the client holds for a player variable: the value its interfaces render from, such as the quest points
     * behind "Quest Points: %1".
     */
    public varp(index: number): Promise<{ index: number; value: number }> {
        return this.client.call('varp', { index });
    }

    /**
     * One event of a key on the keyboard: "space", a digit, or "numpad" and a digit (clients with `dialogueKeys`). Down
     * again without up is a held key's repeat. The client reads it in its next loop. Answers with what stood in the
     * chat line, and in an open prompt, when the event came.
     */
    public keyEvent(key: string, down: boolean): Promise<{ chatInput: string; prompt: string | null }> {
        return this.client.call('key_event', { key, down: down ? 1 : 0 });
    }

    /** Presses a key and lets it go. */
    public async pressKey(key: string): Promise<void> {
        await this.keyEvent(key, true);
        await this.keyEvent(key, false);
    }

    /**
     * Holds a key down, or lets it go, by the client's key code (81 is shift). The client reads it when it handles
     * the next click: an admin's shift-click on the minimap sends a move command instead of a walk.
     */
    public key(code: number, down: boolean): Promise<{ code: number; down: boolean }> {
        return this.client.call('key', { code, down: down ? 1 : 0 });
    }

    /**
     * The cutscene camera as the client has it (clients from 97461b33 on): whether it is in use, where it stands and
     * looks as world tiles and heights above the floor, where it is moving and looking to, and any shake. Null outside
     * the game or on an older client.
     */
    public async cutsceneCamera(): Promise<CutsceneCameraView | null> {
        const status = await this.client.call<{ cutscene?: CutsceneCameraView }>('status', {});
        return status.cutscene ?? null;
    }

    /**
     * Writes the current frame as a PNG. Evidence, not an oracle. The path is resolved here because the client
     * process has a working directory of its own.
     */
    public async screenshot(path: string): Promise<string> {
        const result = await this.client.call<{ path: string }>('screenshot', { path: resolve(path) });
        return result.path;
    }

    /**
     * Finds the first entity in a look whose name matches and which offers `option`, or null.
     */
    /**
     * The nearest entity of that name, offering that option if one is given, which is the one a person would
     * click. The client lists entities in scene order, and the farthest match can sit at the edge of the view
     * where its menu depends on the camera having settled.
     */
    public static find(look: Look, name: string, option?: string): EntityView | null {
        const distance = (entity: EntityView): number =>
            Math.max(Math.abs(entity.at.x - look.self.position.x), Math.abs(entity.at.y - look.self.position.y));

        return (
            look.entities
                .filter(
                    entity =>
                        entity.name !== null &&
                        entity.name.toLowerCase() === name.toLowerCase() &&
                        (option === undefined || entity.options.some(offered => offered.toLowerCase() === option.toLowerCase())),
                )
                .sort((a, b) => distance(a) - distance(b))[0] ?? null
        );
    }
}
