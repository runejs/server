import { findItem } from '@engine/config/config-handler';
import { isNpc } from '@engine/world/actor/util';
import { reachesObject } from '@engine/world/map/reach';
import { tileFlagsIn } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { underAttackBy } from '@plugins/combat/core/combat-state';
import type { LandscapeObject } from '@runejs/filestore';
import type { EntityView, Look, PlayerChannel, WidgetView } from '../../player';
import type { Scene } from '../../scene';
import type { Lockstep } from '../../time';
import { Planner, type Tile, keyOf } from './planner';

const INVENTORY = 3;
const CONTINUE = 'Click here to continue';
const MENU = /^select an option$/i;
const OUT_OF_REACH = "I can't reach that!";
/** Somebody or something in the scene: its name, its id, or a pattern for its name. */
export type What = string | number | RegExp;
interface Using {
    /** The one nearest this tile, not the one nearest the player. */
    near?: Tile;
    choices?: string[];
    /** So many ticks with nothing happening, and it is over. */
    quiet?: number;
}

/** The cache writes one option several ways: Climb-down, Climb-Down, Climb down. */
const sameOption = (one: string, other: string): boolean => one.toLowerCase().replace(/ /g, '-') === other.toLowerCase().replace(/ /g, '-');
const far = (one: Tile, other: Tile): number => Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y));

/**
 * Plays as a player does, on foot and by clicks: over the whole map by the way a player with a map would take, up stairs, through doors, in
 * talk, and at whatever is clicked on the way. Every click is one the client offers, and what a scene looks at is what the client showed:
 * `chat` holds the game's messages, and a conversation is given back box by box.
 */
export class Walker {
    public readonly chat: string[] = [];
    private readonly planner: Planner;
    private view!: Look;
    private stuck = 0;
    private outOfReach = -1;

    public constructor(
        private readonly scene: Scene,
        private readonly client: PlayerChannel,
        private readonly time: Lockstep,
    ) {
        this.planner = new Planner(scene.world);
    }

    public get me() {
        return this.scene.world.findPlayer(this.scene.username)!;
    }

    public get at(): Tile & { level: number } {
        const { x, y, level } = this.me.position;
        return { x, y, level };
    }

    public async step(ticks = 1): Promise<void> {
        for (let n = 0; n < ticks; n++) {
            for (const { type, message } of (await this.time.advance(1)).observations) {
                if (type === 'message.ReceiveChatboxMessage') {
                    this.chat.push(String(message));
                    if (message === OUT_OF_REACH) {
                        this.outOfReach = this.time.tick;
                    }
                }
            }
            this.view = await this.client.look(14);
        }
    }

    public count(key: string): number {
        return this.me.inventory.amount(findItem(key)!.gameId);
    }

    // ---- getting about

    /** Walks to a tile, or to within so many of it, opening the doors on the way. */
    public async go(x: number, y: number, near = 0): Promise<void> {
        await this.closeScreen();
        // Whoever stood in the way last time has gone on
        this.stuck = 0;
        this.planner.blocked.clear();
        for (let tries = 0; tries < 25 && far(this.at, { x, y }) > near; tries++) {
            const steps = this.planner.plan(this.at, { x, y }, near);
            const index = steps.findIndex(({ door }) => door);
            const free = index === -1 ? steps : steps.slice(0, index);
            await this.follow(free);
            if (index === -1 || (free.length && far(this.at, free[free.length - 1]) > 0)) {
                continue;
            }
            const { door, ...beyond } = steps[index];
            await this.through(door!, beyond);
        }
        if (far(this.at, { x, y }) > near) {
            throw new Error(`Never got to ${x},${y}: at ${this.at.x},${this.at.y}`);
        }
    }

    /** Walks up to something that stands on a tile, to wherever it can be used from. */
    private async goBeside({ x, y }: Tile): Promise<void> {
        const { level } = this.at;
        const { instance } = this.me;
        const flags = (fx: number, fy: number) => tileFlagsIn(instance, fx, fy, level);
        const objects = (await this.client.look(25)).entities
            .filter(({ type, at }) => type === 'object' && at.x === x && at.y === y)
            .map(({ id }) => this.scene.world.findObjectAtLocation(this.me, id!, new Position(x, y, level)).object)
            .filter(Boolean) as LandscapeObject[];
        let best: { side: Tile; length: number } | null = null;
        for (let dx = -2; dx <= 4; dx++) {
            for (let dy = -2; dy <= 4; dy++) {
                const side = { x: x + dx, y: y + dy };
                const serves = objects.length
                    ? objects.some(object => reachesObject(flags, side, object))
                    : Math.abs(dx) + Math.abs(dy) <= 1;
                if (!serves) {
                    continue;
                }
                try {
                    const { length } = this.planner.plan(this.at, side, 0, 150_000);
                    if (!best || length < best.length) {
                        best = { side, length };
                    }
                } catch {
                    // Not from that side
                }
            }
        }
        if (!best) {
            throw new Error(`No way beside ${x},${y} from ${this.at.x},${this.at.y}`);
        }
        await this.go(best.side.x, best.side.y);
    }

    private async follow(path: Tile[]): Promise<void> {
        let index = 0;
        let clicked = -1;
        let still = 0;
        let previous = this.at;
        while (path.length && far(this.at, path[path.length - 1]) > 0) {
            for (let i = index; i < Math.min(path.length, index + 30); i++) {
                if (far(path[i], this.at) === 0) {
                    index = i;
                }
            }
            const target = Math.min(path.length - 1, index + 18);
            if (clicked === -1 || still >= 2 || (target > clicked && clicked - index < 5)) {
                if (still >= 6) {
                    // Where the way was thought to be open and is not
                    if (++this.stuck > 2) {
                        const wall = path[Math.min(path.length - 1, index + 1)];
                        this.planner.blocked.add(keyOf(wall.x, wall.y));
                    }
                    return;
                }
                const nearer = path[Math.min(path.length - 1, index + 8)];
                await this.client
                    .walkTo(path[target].x, path[target].y)
                    .catch(() => this.client.walkTo(nearer.x, nearer.y))
                    .catch(() => null);
                clicked = target;
            }
            await this.step();
            // Whoever speaks to a passer-by, as Romeo does
            if (await this.isTalking()) {
                await this.converse([], true);
            }
            still = far(this.at, previous) === 0 ? still + 1 : 0;
            if (far(this.at, previous) > 12) {
                return;
            }
            previous = this.at;
        }
    }

    private async through(door: LandscapeObject, beyond: Tile): Promise<void> {
        const shut = async () =>
            (await this.client.look(14)).entities.find(
                ({ type, at, options }) => type === 'object' && at.x === door.x && at.y === door.y && options.includes('Open'),
            );
        const from = this.at;
        const leaf = await shut();
        if (leaf) {
            await this.click(leaf.ref, 'Open');
            for (let n = 0; n < 8 && (await shut()) && far(this.at, from) < 1; n++) {
                await this.step();
            }
            if ((await shut()) && far(this.at, from) < 1) {
                this.planner.shut.add(`${door.x},${door.y}`);
                return;
            }
        }
        for (let n = 0; n < 4 && far(this.at, beyond) > 0; n++) {
            if (n === 0) {
                await this.client.walkTo(beyond.x, beyond.y).catch(() => null);
            }
            await this.step();
        }
    }

    /** Up or down a stair or ladder. */
    public async climb(way: 'Climb-up' | 'Climb-down', near?: Tile): Promise<void> {
        const before = this.at;
        const gone = () => this.at.level !== before.level || far(this.at, before) >= 50;
        const name = /stair|ladder|trapdoor/i;
        for (let tries = 0; tries < 2 && !gone(); tries++) {
            if (tries && near) {
                await this.goBeside(near);
            }
            await this.use(name, way, { near, quiet: 2 });
            for (let n = 0; n < 6 && !gone(); n++) {
                await this.step();
            }
        }
        if (!gone()) {
            throw new Error(`${way} at ${before.x},${before.y},${before.level} led nowhere`);
        }
    }

    // ---- finding and clicking

    private matches(entity: { name: string | null; id?: number | null }, what: What): boolean {
        if (typeof what === 'number') {
            return entity.id === what;
        }
        return typeof what === 'string' ? entity.name === what : what.test(entity.name ?? '');
    }

    public async seen(what: What, type: 'npc' | 'object', { near = this.at, option }: { near?: Tile; option?: string } = {}) {
        const away = ({ at }: EntityView) => Math.hypot(at.x - near.x, at.y - near.y);
        return (await this.client.look(20)).entities
            .filter(
                entity =>
                    entity.type === type &&
                    this.matches(entity, what) &&
                    (!option || entity.options.some(each => sameOption(each, option))),
            )
            .sort((one, other) => away(one) - away(other))[0] as EntityView | undefined;
    }

    private async find(what: What, type: 'npc' | 'object', option?: string, near?: Tile): Promise<EntityView> {
        for (let tries = 0; tries < 4; tries++) {
            const found = await this.seen(what, type, { near, option });
            if (found) {
                return found;
            }
            await this.step(5);
        }
        throw new Error(`No ${what}${option ? ` with "${option}"` : ''} in sight of ${this.at.x},${this.at.y}`);
    }

    /** Clicks something in the scene, turning the camera a little until the client offers the option. */
    private async click(ref: string, option: string): Promise<void> {
        for (let turn = 0; turn < 40; turn++) {
            const menu = await this.client.menuFor(ref).catch(() => null);
            const row = menu?.options.find(each => sameOption(each, option) || (option === 'Use' && each.startsWith('Use')));
            // Whoever has moved out of the picture since the look is looked for again
            if (
                row &&
                (await this.client.click(ref, row).then(
                    () => true,
                    () => false,
                ))
            ) {
                return;
            }
            if (turn === 0) {
                await this.client.camera('up', 100);
            } else if (turn % 10 === 9) {
                await this.client.camera('down', 25);
            } else {
                await this.client.camera('left', 20);
            }
            if (turn % 2) {
                await this.step();
            }
        }
        throw new Error(`"${option}" is not offered for ${ref}`);
    }

    /** Uses an object, and waits until all that comes of it is over. */
    public async use(what: What, option: string, { near, choices = [], quiet }: Using = {}): Promise<string[]> {
        const { ref } = await this.find(what, 'object', option, near);
        await this.click(ref, option);
        return this.outcome(choices, quiet);
    }

    /** Any option of somebody that is no talk, and waits until all that comes of it is over. */
    public async useNpc(who: What, option: string, { near, choices = [], quiet }: Using = {}): Promise<string[]> {
        const { ref } = await this.find(who, 'npc', option, near);
        await this.click(ref, option);
        return this.outcome(choices, quiet);
    }

    /** Uses something carried on somebody or something in the scene. */
    public async useOn(item: string, what: What, type: 'npc' | 'object', { near, choices = [], quiet }: Using = {}): Promise<string[]> {
        const target = await this.find(what, type, undefined, near);
        await this.item(item, 'Use');
        await this.click(target.ref, 'Use');
        return this.outcome(choices, quiet);
    }

    /** An option of something carried. */
    public async item(key: string, option: string): Promise<void> {
        await this.client.openTab(INVENTORY);
        await this.step();
        const { gameId } = findItem(key)!;
        const held = (await this.client.look(0)).inventory.find(({ id }) => id === gameId);
        if (!held) {
            throw new Error(`No ${key} is carried`);
        }
        await this.client.click(held.ref, option);
    }

    /** Uses something carried on another thing carried. */
    public async combine(item: string, onItem: string, { choices = [], quiet }: Using = {}): Promise<string[]> {
        await this.item(item, 'Use');
        await this.step();
        const { gameId } = findItem(onItem)!;
        const target = (await this.client.look(0)).inventory.find(({ id }) => id === gameId);
        if (!target) {
            throw new Error(`No ${onItem} is carried`);
        }
        await this.click(target.ref, 'Use');
        return this.outcome(choices, quiet);
    }

    /** Waits until the player stands still with nothing said for so long; talks through what is said. */
    public async outcome(choices: string[] = [], quiet = 4): Promise<string[]> {
        const said: string[] = [];
        for (let still = 0, n = 0; still < quiet && n < 200; n++) {
            const before = this.at;
            await this.step();
            if (await this.isTalking()) {
                said.push(...(await this.converse(choices)));
                still = 0;
                continue;
            }
            // A script that holds the player, as one searching a cupboard, says nothing for as long as it likes
            const busy = this.me.lock.locked || this.me.delayManager.isDelayed() || (this.view.self.animation ?? -1) !== -1;
            still = far(before, this.at) === 0 && before.level === this.at.level && !busy ? still + 1 : 0;
        }
        return said;
    }

    /** Picks something up off the ground, waiting for it to lie there. */
    public async take(key: string, wait = 120): Promise<void> {
        const { gameId } = findItem(key)!;
        const before = this.count(key);
        const until = this.time.tick + wait;
        while (this.time.tick <= until) {
            const [lies] = (await this.client.look(20)).groundItems
                .filter(({ id }) => id === gameId)
                .sort((one, other) => far(one.at, this.at) - far(other.at, this.at));
            if (!lies) {
                await this.step();
                continue;
            }
            await this.click(lies.ref, 'Take');
            for (let n = 0; n < 30 && this.count(key) === before; n++) {
                await this.step();
                if (this.outOfReach >= this.time.tick - 1) {
                    await this.goBeside(lies.at);
                    break;
                }
            }
            if (this.count(key) > before) {
                return;
            }
        }
        throw new Error(`No ${key} could be taken near ${this.at.x},${this.at.y}`);
    }

    /** Reaches for something on the ground, or uses something carried on it, and waits until all that comes of it is over, had or not. */
    public async reachFor(key: string, using?: string): Promise<string[]> {
        const { gameId } = findItem(key)!;
        if (using) {
            await this.item(using, 'Use');
        }
        const [lies] = (await this.client.look(20)).groundItems
            .filter(({ id }) => id === gameId)
            .sort((one, other) => far(one.at, this.at) - far(other.at, this.at));
        if (!lies) {
            throw new Error(`No ${key} lies near ${this.at.x},${this.at.y}`);
        }
        await this.click(lies.ref, using ? 'Use' : 'Take');
        return this.outcome();
    }

    // ---- talk

    public async isTalking(): Promise<boolean> {
        const { chatbox, dialogue } = (await this.client.look(0)).interfaces;
        return (chatbox ?? -1) !== -1 || (dialogue ?? -1) !== -1;
    }

    private async box(): Promise<WidgetView[]> {
        const { widgets } = await this.client.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .filter(({ visible, text }) => visible && text)
            .sort((one, other) => one.y - other.y || one.x - other.x);
    }

    /**
     * Clicks a conversation to its end and gives its boxes in order: a line as "Cook What am I to do?", a menu as its options between bars,
     * "What's wrong? | Nice hat!". `choices` are taken out as they are made, the first that is offered before the others. A menu without one of them is an error, unless `whatever`:
     * then the last is taken, as by somebody who has no time for it.
     */
    private async converse(choices: string[], whatever = false): Promise<string[]> {
        const said: string[] = [];
        let drawn = '';
        let isNew = true;
        for (let silent = 0; silent < 3; ) {
            const box = await this.box();
            const lines = box.map(({ text }) => text!).filter(text => text !== CONTINUE);
            const text = lines.join(' ');
            if (!box.length || text !== drawn) {
                silent = box.length ? 0 : silent + 1;
                isNew ||= text !== drawn;
                drawn = text;
                await this.step();
                continue;
            }
            const next = box.find(each => each.text === CONTINUE);
            // The title stands over the options. A line of a set piece has nothing to click either, and goes by itself
            const isMenu = !next && box.some(each => MENU.test(each.text!) || !!each.buttonType);
            const options = isMenu ? box.slice(1) : [];
            if (isNew) {
                said.push(isMenu ? options.map(option => option.text).join(' | ') : text);
                isNew = false;
            }
            const picked = choices.map(line => options.find(({ text }) => text === line)).find(Boolean);
            const choice = picked ?? (whatever ? options[options.length - 1] : undefined);
            const clicked = next ?? choice;
            if (!clicked) {
                if (isMenu) {
                    throw new Error(`None of "${choices.join('", "')}" is among ${lines.join(' | ')}`);
                }
                await this.step();
                continue;
            }
            if (picked) {
                choices.splice(choices.indexOf(picked.text!), 1);
            }
            await this.client.click(clicked.ref);
            // The same words twice are two boxes
            drawn = '';
            isNew = true;
            await this.step();
        }
        return said;
    }

    /** Hears out whoever is about to speak, and waits for no more: where a fight goes on after the talk, `outcome` would stand through it. */
    public async hearOut(choices: string[] = []): Promise<string[]> {
        for (let n = 0; n < 10 && !(await this.isTalking()); n++) {
            await this.step();
        }
        return this.converse([...choices]);
    }

    /** Who has struck the player of late: a blow ends a talk, which else looks like one that was never written on. */
    private struckBy(): string {
        const strikers = underAttackBy(this.me).map(each => (isNpc(each) ? each.key : 'a player'));
        return strikers.length ? `; the player is under attack by ${strikers.join(', ')}` : '';
    }

    /**
     * Talks to somebody, going after them when they have strayed behind a wall; the choices are all to be offered. `quiet` as for `outcome`, 0 where
     * a fight comes of it.
     */
    public async talk(who: What, choices: string[] = [], option = 'Talk-to', quiet = 2): Promise<string[]> {
        const left = [...choices];
        for (let tries = 0; tries < 5; tries++) {
            const npc = await this.find(who, 'npc', option);
            // Whoever stands behind something from here is walked up to, and asked from there
            const clicked = await this.click(npc.ref, option).then(
                () => true,
                () => false,
            );
            for (let n = 0; clicked && n < 40; n++) {
                await this.step();
                if (await this.isTalking()) {
                    const said = [...(await this.converse(left)), ...(await this.outcome(left, quiet))];
                    if (left.length) {
                        throw new Error(`${who} never offered "${left.join('", "')}", but said ${said.join(' / ')}${this.struckBy()}`);
                    }
                    return said;
                }
                if (this.outOfReach >= this.time.tick - 1) {
                    break;
                }
            }
            const { at } = (await this.client.look(25)).entities.find(({ ref }) => ref === npc.ref) ?? npc;
            // To where they stand: a tile beside it may be the other side of a wall
            await this.go(at.x, at.y).catch(() => this.step(10));
        }
        throw new Error(`${who} never answered`);
    }

    // ---- screens

    /** The lines of the scroll, book or window that is open. */
    public async screen(): Promise<string[]> {
        return ((await this.client.interfaces()).widgets.screen ?? [])
            .filter(({ text, hidden }) => text && !hidden)
            .map(({ text }) => text!);
    }

    private async hasScreen(): Promise<boolean> {
        return ((await this.client.look(0)).interfaces.screen ?? -1) !== -1;
    }

    /** By its cross or its "Close", or by the step away that shuts what has neither. */
    public async closeScreen(): Promise<void> {
        if (!(await this.hasScreen())) {
            return;
        }
        const close = ((await this.client.interfaces()).widgets.screen ?? []).find(
            ({ option, text, visible }) => visible !== false && (/^close/i.test(option ?? '') || /^close( window)?$/i.test(text ?? '')),
        );
        if (close) {
            await this.client.click(close.ref);
        }
        await this.step();
        if (await this.hasScreen()) {
            this.me.interfaceState.closeAllSlots();
            await this.step();
        }
    }

    public async window(): Promise<void> {
        for (let n = 0; n < 30; n++) {
            if (await this.hasScreen()) {
                return;
            }
            await this.step();
        }
        throw new Error('No window opened');
    }

    /** Presses a button of an open window. */
    public async press(group: number, child: number): Promise<void> {
        await this.client.click(`widget:${(group << 16) | child}`);
        await this.step();
    }

    /** Buys one of an item from a keeper. */
    public async buy(keeper: What, item: string): Promise<void> {
        const { ref } = await this.find(keeper, 'npc', 'Trade');
        await this.click(ref, 'Trade');
        await this.window();
        const { gameId, name } = findItem(item)!;
        const held = this.count(item);
        const panels = ((await this.client.interfaces()).widgets.screen ?? []).filter(({ items }) =>
            items?.some(({ id }) => id === gameId),
        );
        // A container's width and height are its columns and rows
        for (const { x, y, width, height } of panels) {
            for (let dy = 10; dy < height * 48 && this.count(item) === held; dy += 12) {
                for (let dx = 10; dx < width * 48 && this.count(item) === held; dx += 12) {
                    const row = (await this.client.menuAt(x + dx, y + dy).catch(() => null))?.menu.find(
                        ({ option, text }) => /^Buy.1$/i.test(option) && text.includes(name),
                    );
                    if (row) {
                        await this.client.menuPick(x + dx, y + dy, row.option);
                        await this.step(2);
                    }
                }
            }
        }
        await this.closeScreen();
        if (this.count(item) === held) {
            throw new Error(`${keeper} sold no ${item}`);
        }
    }

    // ---- fighting

    /** Fights somebody until they are gone. */
    public async fight(who: What): Promise<void> {
        const foe = await this.find(who, 'npc', 'Attack');
        await this.click(foe.ref, 'Attack');
        let last = '';
        for (let n = 0, idle = 0; n < 400; n++) {
            await this.step();
            const now = this.view.entities.find(({ ref }) => ref === foe.ref);
            if (!now) {
                return;
            }
            const state = JSON.stringify([now.hitpoints, this.view.skills.hitpoints?.level]);
            idle = state === last ? idle + 1 : 0;
            last = state;
            if (idle >= 10) {
                idle = 0;
                await this.click(foe.ref, 'Attack').catch(() => null);
            }
        }
        throw new Error(`${who} still stands`);
    }
}
