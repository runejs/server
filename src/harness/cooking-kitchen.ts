import { findItem } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** A range two tiles long, used from its east side, beside the player's tile. */
const RANGE = 2728;
/** A fire, on the tile east of the player's. */
const FIRE = 2732;
/** "How many would you like to cook?", and its lines. */
const HOW_MANY = 307;
const COOK = { All: 3, '5': 5 };
export const KITCHEN = { x: 3222, y: 3218 };
const SOURCES: Record<string, string> = {
    range: `object:${RANGE}@${KITCHEN.x},${KITCHEN.y + 1}`,
    fire: `object:${FIRE}@${KITCHEN.x + 1},${KITCHEN.y}`,
};

/**
 * A cook in the client with a range at hand, for the scenes of what is made by hand and then baked: carries what a test
 * names, uses one item on another or on the range, and gives what was said and what is held after.
 */
export class Kitchen {
    private constructor(
        private readonly scene: Scene,
        public readonly player: PlayerChannel,
        public readonly time: Lockstep,
    ) {}

    /** `beside`: another object to use, on the tile west of the player's. */
    public static async open(seed: number, level = 99, beside?: number): Promise<Kitchen> {
        const scene = await Scene.create({ seed });
        scene.placePlayer({ at: KITCHEN, skills: { cooking: level } });
        scene.spawnObject({ id: RANGE, at: { x: KITCHEN.x, y: KITCHEN.y + 1 }, type: 10 });
        scene.spawnObject({ id: FIRE, at: { x: KITCHEN.x + 1, y: KITCHEN.y } });
        if (beside !== undefined) {
            scene.spawnObject({ id: beside, at: { x: KITCHEN.x - 1, y: KITCHEN.y }, type: 10 });
        }
        const { player, time } = await scene.begin();
        await time.advance(2);
        await player.openTab(3);
        return new Kitchen(scene, player, time);
    }

    public close(): Promise<void> {
        return this.scene.destroy();
    }

    public get cook() {
        return this.scene.world.findPlayer(this.scene.username)!;
    }

    public get experience(): number {
        return this.cook.skills.get(Skill.COOKING).exp;
    }

    /** The level and its experience: a level lowered alone climbs back, one every hundred ticks, as a drained stat does. */
    public setLevel(level: number): void {
        const { skills } = this.cook;
        skills.setExp(Skill.COOKING, skills.getExpForLevel(level));
        skills.setLevel(Skill.COOKING, level);
    }

    /** Empties the inventory and fills it with these, in order. */
    public async carry(...keys: string[]): Promise<void> {
        this.cook.interfaceState.closeAllSlots();
        this.cook.inventory.clear();
        keys.forEach(key => this.cook.giveItem(findItem(key)!.gameId));
        await this.time.advance(1);
    }

    /** Logs out and in again. */
    public relog(): Promise<void> {
        return this.scene.relog(this.time);
    }

    /** What is held, by key, in the order of the slots. */
    public get held(): string[] {
        return this.cook.inventory.items.filter(Boolean).map(item => findItem(item!.itemId)!.key);
    }

    private slot(key: string): number {
        const id = findItem(key)!.gameId;
        return this.cook.inventory.items.findIndex(item => item?.itemId === id);
    }

    /** Uses one carried item on another, or on the range or the fire, and gives what is said over the ticks after. */
    public async use(item: string, on: string, ticks = 2): Promise<string[]> {
        await this.player.click(`item:${this.slot(item)}`, 'Use');
        const target = SOURCES[on] ?? (on.startsWith('object:') ? on : undefined) ?? `item:${this.slot(on)}`;
        const row = (await this.player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await this.player.click(target, row.option);
        return this.wait(ticks);
    }

    /** Chooses an option of a carried item. */
    public async choose(item: string, option: string): Promise<string[]> {
        await this.player.click(`item:${this.slot(item)}`, option);
        return this.wait(2);
    }

    /** Uses one thing on another, and stops at the tick a box opens: walking round to a range or a churn takes a few. */
    public async useAndBeAsked(item: string, on: string): Promise<void> {
        await this.use(item, on, 0);
        for (let tick = 0; tick < 12 && !this.asking; tick++) {
            await this.time.advance(1);
        }
        expect(this.asking).toBe(true);
    }

    /** Chooses how many of several to cook, a line of "How many would you like to cook?", this many ticks after it opens. */
    public async cookMany(raw: string, amount: 'All' | '5', after = 1, on = 'range'): Promise<void> {
        await this.useAndBeAsked(raw, on);
        await this.wait(after - 1);
        await this.player.click(`widget:${(HOW_MANY << 16) | COOK[amount]}`, `Cook ${amount}`);
    }

    /** Whether a box is open in the chatbox, on the server. */
    public get asking(): boolean {
        return this.cook.interfaceState.widgetOpen('chatbox');
    }

    /** What the chatbox says over these ticks. */
    public async wait(ticks: number): Promise<string[]> {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            seen.push(...(await this.time.advance(1)).observations);
        }
        // What changed on the last tick is drawn on the next
        if (ticks > 1) {
            await this.checkShown();
        }
        return seen.filter(each => each.type === 'message.ReceiveChatboxMessage').map(each => String(each.message));
    }

    /** The client shows what the server says is held, slot by slot. */
    private async checkShown(): Promise<void> {
        const shown = (await this.player.look(0)).inventory.map(({ slot, id, amount }) => `${slot}: ${amount} x ${id}`);
        const held = this.cook.inventory.items.flatMap((item, slot) => (item ? [`${slot}: ${item.amount} x ${item.itemId}`] : []));
        expect(shown).toEqual(held);
    }

    /** The lines and choices of the box open in the chatbox. */
    public async box(): Promise<string[]> {
        const { widgets } = await this.player.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text!);
    }

    /** Clicks a line or a choice of that box. */
    public async click(text: string): Promise<string[]> {
        const { widgets } = await this.player.interfaces();
        const line = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].find(widget => widget.visible && widget.text === text)!;
        await this.player.click(line.ref);
        return this.wait(2);
    }
}
