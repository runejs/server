import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';
import { Conversation } from './conversation';

/**
 * What the scenes of the way to Waterbirth share: its people and door-supports, placed where the world has them in a world without
 * its monsters, and one of the two players going about there by the client.
 */
export const JARVALD_AT_RELLEKKA = { x: 2621, y: 3683 };
export const JARVALD_ON_THE_ISLAND = { x: 2544, y: 3761 };

export const placeJarvald = async (scene: Scene): Promise<void> => {
    await scene.spawnNpc('rs:unnamed_2435', JARVALD_AT_RELLEKKA);
    await scene.spawnNpc('rs:jarvald:2438', JARVALD_ON_THE_ISLAND);
};

export const placeSupports = async (scene: Scene): Promise<{ south: Npc; west: Npc; north: Npc }> => ({
    south: (await scene.spawnNpc('rs:door_support', { x: 2545, y: 10141 })) as Npc,
    west: (await scene.spawnNpc('rs:door_support:2443', { x: 2543, y: 10143 })) as Npc,
    north: (await scene.spawnNpc('rs:door_support:2446', { x: 2545, y: 10145 })) as Npc,
});

const CONTINUE = 'Click here to continue';

export class Traveller {
    public readonly heard: string[] = [];
    private readonly chat: Conversation;

    public constructor(
        public readonly me: Player,
        public readonly client: PlayerChannel,
        private readonly time: Lockstep,
    ) {
        this.chat = new Conversation(client, time);
        const sendMessage = me.sendMessage.bind(me);
        me.sendMessage = ((...args: Parameters<Player['sendMessage']>) => {
            this.heard.push(String(args[0]));
            return sendMessage(...args);
        }) as Player['sendMessage'];
    }

    public get at(): [x: number, y: number, level: number] {
        const { x, y, level } = this.me.position;
        return [x, y, level];
    }

    public isAt(x: number, y: number): boolean {
        return this.me.position.x === x && this.me.position.y === y;
    }

    /** Waits until something is so, and says for how many ticks. */
    public async until(what: string, so: () => boolean, atMost = 80): Promise<number> {
        for (let ticks = 0; ticks <= atMost; ticks++) {
            if (so()) {
                return ticks;
            }
            await this.time.advanceAll(1);
        }
        throw new Error(`${this.me.username} at ${this.at} waited ${atMost} ticks for ${what}`);
    }

    /** Walks there over the tiles given, each in the client's loaded scene from the one before. */
    public async walk(...tiles: [x: number, y: number][]): Promise<void> {
        await this.catchUp();
        for (const [x, y] of tiles) {
            await this.client.walkTo(x, y);
            await this.until(`${x},${y}`, () => this.isAt(x, y));
        }
        await this.catchUp();
    }

    /** The client is told in the next tick what changed between two: where it stands, that a door opened. */
    private async catchUp(): Promise<void> {
        await this.time.advanceAll(1);
    }

    public async use(objectId: number, option: string): Promise<void> {
        await this.catchUp();
        const object = (await this.client.look(8)).entities.find(({ type, id }) => type === 'object' && id === objectId);
        if (!object) {
            throw new Error(`no object ${objectId} in sight of ${this.at}`);
        }
        await this.click(object.ref, option);
    }

    /** Uses a way, and waits until they stand on its other side. */
    public async take(objectId: number, option: string, [x, y, level]: readonly [number, number, number]): Promise<void> {
        await this.use(objectId, option);
        await this.until(`${objectId} to lead to ${x},${y},${level}`, () => this.isAt(x, y) && this.me.position.level === level, 20);
        // For the client to load where it is
        await this.time.advanceAll(2);
    }

    /** Clicks something in the scene, turning the camera to it if it is out of view. */
    private async click(ref: string, option: string): Promise<void> {
        const isOffered = (await this.client.menuFor(ref).catch(() => null))?.options.includes(option);
        await (isOffered ? this.client.click(ref, option) : clickInView(this.client, this.time, ref, option));
    }

    public async clickNpc(npc: Npc, option: string): Promise<void> {
        await this.catchUp();
        await this.click(`npc:${npc.worldIndex}`, option);
    }

    public async speakTo(name: string, option: string): Promise<void> {
        const npc = (await this.client.look(12)).entities.find(entity => entity.type === 'npc' && entity.name === name);
        if (!npc) {
            throw new Error(`no ${name} in sight of ${this.at}`);
        }
        await this.client.click(npc.ref, option);
    }

    /** Clicks a talk on until the box shows a text, whole or among the rest; gives what was said until then, that included. */
    public async hear(text: string): Promise<string> {
        const said: string[] = [];
        for (let step = 0; step < 90; step++) {
            const shown = await this.chat.text();
            said.push(...shown.filter(line => !said.includes(line)));
            if (shown.join(' ').includes(text)) {
                return said.join(' ');
            }
            if (shown.includes(CONTINUE)) {
                await this.answer(CONTINUE);
            } else {
                await this.time.advanceAll(1);
            }
        }
        throw new Error(`${this.me.username} never heard "${text}"; the last said: ${JSON.stringify(said.slice(-4))}`);
    }

    /** Goes through a talk to each of the choices in turn, menus with a title of their own among them; gives what was said until then. */
    public async choose(...choices: string[]): Promise<string> {
        const said: string[] = [];
        for (const choice of choices) {
            said.push(await this.hear(choice));
            await this.answer(choice);
        }
        return said.join(' ');
    }

    /** Clicks on from the box that shows now. */
    public next(): Promise<void> {
        return this.answer(CONTINUE);
    }

    /** Clicks a line, and waits for the box to show something else. A box just drawn takes no click until it is drawn once more. */
    private async answer(line: string): Promise<void> {
        await this.time.advanceAll(1);
        const before = (await this.chat.text()).join();
        await this.chat.click(line);
        for (let ticks = 0; ticks < 5 && (await this.chat.text()).join() === before; ticks++) {
            await this.time.advanceAll(1);
        }
    }

    /** Clicks a talk to its end, and gives what was said. */
    public async hearOut(): Promise<string> {
        return (await this.chat.through([])).join(' ');
    }
}
