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
    self: { position: Position; level: number; animation: number | null; name: string | null };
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

export interface Click extends Menu {
    clicked: MenuRow;
}

/**
 * What a player can do: look, read a menu, click. Served entirely by the client process, which has no access to
 * the server beyond the game connection itself.
 */
export class PlayerChannel {
    public constructor(private readonly client: ClientProcess) {}

    /**
     * A snapshot of everything the client currently models, out to `radius` tiles for scene entities.
     */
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
     * Chooses `option` from the entity's menu. Rejects if the option is not offered, naming what was.
     */
    public click(entity: string, option: string): Promise<Click> {
        return this.client.call<Click>('click', { entity, option });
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
     * Writes the current frame as a PNG. Evidence, not an oracle.
     */
    public async screenshot(path: string): Promise<string> {
        const result = await this.client.call<{ path: string }>('screenshot', { path });
        return result.path;
    }

    /**
     * Finds the first entity in a look whose name matches and which offers `option`, or null.
     */
    public static find(look: Look, name: string, option?: string): EntityView | null {
        return (
            look.entities.find(
                entity =>
                    entity.name !== null &&
                    entity.name.toLowerCase() === name.toLowerCase() &&
                    (option === undefined || entity.options.some(offered => offered.toLowerCase() === option.toLowerCase())),
            ) ?? null
        );
    }
}
