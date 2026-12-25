import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type OwnedHouse, type OwnedRoom, planeOf } from '@plugins/skills/construction/owned-house';
import { arriveHome } from '@plugins/skills/construction/visits';
import type { EntityView, PlayerChannel } from '../player';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';
import { type PictureMenu, pickPicture } from './pick-picture';

/** The south-west tile of the garden a house begins with; the rooms lie around it, eight tiles each. */
export const GARDEN = { x: 6448, y: 6448 };

const PATIENCE = 25;
const HOUSE_OPTIONS = { tab: 11, tabWidget: 261, opens: 5, widget: 398 };

/**
 * A scene in a house of the player's own, with rooms furnished beforehand: what the client sees there, and what a player does with it. Building it is
 * player-house.scene.test.ts's.
 */
export class AtHome {
    public constructor(
        private readonly scene: Scene,
        private readonly player: PlayerChannel,
        private readonly time: Lockstep,
        private readonly username = scene.username,
    ) {}

    public get self(): Player {
        return this.scene.world.findPlayer(this.username)!;
    }

    /** Gives the player a house of the first garden and these rooms, and puts them in it, by its portal. */
    public async settle(rooms: (Omit<OwnedRoom, 'level'> & Partial<Pick<OwnedRoom, 'level'>>)[], building = false): Promise<void> {
        this.self.savedMetadata.house = {
            town: 'rimmington',
            style: 'basic_wood',
            rooms: [
                { kind: 'garden', x: 0, y: 0, level: 0, turn: 1, pieces: { centrepiece: 'exit_portal' } },
                ...rooms.map(room => ({ level: 0, ...room })),
            ],
        } satisfies OwnedHouse;
        await this.goHome(building);
    }

    /** Puts the player in the house they have, by its portal. */
    public async goHome(building = false): Promise<void> {
        // As the way in by the portal does: whatever was open is shut
        this.self.interfaceState.closeAllSlots();
        arriveHome(this.self, building);
        await this.time.advance(3);
    }

    /** Puts the player on a tile of the room at this place of the house. */
    public async standIn(room: { x: number; y: number; level?: number }, tile: { x: number; y: number }): Promise<void> {
        const plane = planeOf({ level: room.level ?? 0 });
        this.self.teleport(new Position(GARDEN.x + room.x * 8 + tile.x, GARDEN.y + room.y * 8 + tile.y, plane), true, true);
        await this.time.advance(3);
    }

    public held(key: string | number): number {
        return this.self.inventory.amount(key);
    }

    /** What the player is made to hear while `during` lasts, each sound by its number, with how many client cycles it waits. */
    public async hears(during: () => Promise<unknown>): Promise<{ id: number; delay: number }[]> {
        const { outgoingPackets } = this.self;
        const heard: { id: number; delay: number }[] = [];
        const own = jest.spyOn(outgoingPackets, 'playSound');
        const placed = jest.spyOn(outgoingPackets, 'playSoundAtPosition');
        try {
            await during();
            heard.push(...own.mock.calls.map(([id, , delay = 0]) => ({ id, delay })));
            heard.push(...placed.mock.calls.map(([id, , , , , delay = 0]) => ({ id, delay })));
        } finally {
            own.mockRestore();
            placed.mockRestore();
        }
        return heard;
    }

    /** What the box in the chatbox says, line after line. */
    public async box(): Promise<string> {
        const { widgets } = await this.player.interfaces();
        const lines = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].filter(({ visible, text }) => visible && text);
        return lines.map(({ text }) => text).join(' ');
    }

    public async chat(): Promise<string[]> {
        return (await this.player.look(0)).chat.map(({ text }) => text);
    }

    public async see(...ids: number[]): Promise<EntityView[]> {
        return (await this.player.look(15)).entities.filter(({ type, id }) => type === 'object' && ids.includes(id!));
    }

    public async use(id: number, option: string): Promise<void> {
        const [target] = await this.see(id);
        if (!target) {
            throw new Error(`No object ${id} in sight`);
        }
        await clickInView(this.player, this.time, target.ref, option);
    }

    /** Uses an item of the pack on an object. */
    public async useOn(item: string | number, id: number, ticks = 5): Promise<void> {
        await this.player.click(`item:${this.self.inventory.findIndex(item)}`, 'Use');
        const [target] = await this.see(id);
        const { menu } = await this.player.menuFor(target.ref);
        await this.player.click(target.ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
        await this.time.advance(ticks);
    }

    /** Clicks this line of the chatbox once it is offered: long enough for a walk through a room. */
    public async choose(option: string, ticks = PATIENCE): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            await this.time.advance(1);
            const { widgets } = await this.player.interfaces();
            const line = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].find(({ visible, text }) => visible && text === option);
            if (line) {
                await this.player.click(line.ref);
                await this.time.advance(1);
                return;
            }
        }
        throw new Error(`Nobody offers "${option}": ${await this.report()}`);
    }

    public async until(done: () => boolean | Promise<boolean>, ticks = PATIENCE): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            if (await done()) {
                return;
            }
            await this.time.advance(1);
        }
        throw new Error(`It did not come to that: ${await this.report()}`);
    }

    /** Waits until this is said, in the chat or in a box. */
    public async says(line: string, ticks = PATIENCE): Promise<void> {
        await this.until(async () => (await this.chat()).includes(line) || (await this.box()).includes(line), ticks);
    }

    /** How things stand, for a scene that waits in vain. */
    private async report(): Promise<string> {
        const { x, y, level } = this.self.position;
        const { interfaces } = await this.player.look(0);
        return JSON.stringify({ at: [x, y, level], interfaces, box: await this.box(), chat: (await this.chat()).slice(-4) });
    }

    /** Presses a button of House Options, behind the button of the options tab. */
    public async houseOption(button: number): Promise<void> {
        await this.player.openTab(HOUSE_OPTIONS.tab);
        await this.time.advance(1);
        await this.player.click(`widget:${(HOUSE_OPTIONS.tabWidget << 16) | HOUSE_OPTIONS.opens}`);
        await this.until(async () => (await this.player.look(0)).interfaces.tabArea === HOUSE_OPTIONS.widget);
        await this.press(HOUSE_OPTIONS.widget, button);
    }

    /** What stands in the house on a server's say, walls and windows too, which have no name for the client to tell. */
    public standing(id: number): number {
        const { instance } = this.self;
        const mods = [...instance.chunkModifications.values()].flatMap(chunk => [...chunk.mods.values()]);
        const isIt = ({ objectId }: { objectId: number }): boolean => objectId === id;
        const hidden = mods.flatMap(({ hiddenObjects }) => hiddenObjects).filter(isIt).length;
        return (
            mods.flatMap(({ spawnedObjects }) => spawnedObjects).filter(isIt).length + instance.map!.allObjects.filter(isIt).length - hidden
        );
    }

    /** Chooses the picture at this place of a furniture menu, once it is up. */
    public async pick(menu: PictureMenu, place: number): Promise<void> {
        await this.until(async () => (await this.screen()) === menu);
        await pickPicture(this.player, menu, place);
    }

    public async screen(): Promise<number | null> {
        return (await this.player.look(0)).interfaces.screen;
    }

    public async press(widget: number, child: number): Promise<void> {
        await this.player.click(`widget:${(widget << 16) | child}`);
        await this.time.advance(2);
    }
}
