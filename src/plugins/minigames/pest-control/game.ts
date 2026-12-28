import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { FULL_RUN_ENERGY, type Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { revive } from '@plugins/combat/core/death';
import { FULL_SPECIAL_ENERGY, setSpecialEnergy } from '@plugins/combat/core/specials';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { logger } from '@runejs/common';
import { type Creature, act, burst, nextCreature, strollsOf } from './creatures';
import {
    PORTALS,
    type PortalData,
    type Tile,
    at,
    inBox,
    island,
    kindOf,
    knight as knightAt,
    lander,
    landing,
    squire as squireAt,
    tilesApart,
} from './data';
import { Defences } from './defences';
import { addPoint } from './points';

/** One boat's trip: the ritual takes twenty minutes (Jagex's guide). */
const RITUAL_TICKS = 2000;
const TICKS_A_MINUTE = 100;

/**
 * A portal lets something out every five ticks from the fourteenth on: 338 of 371 gaps recorded beside one (OSRS), and all of them in games
 * with fifteen players and more.
 *
 * UNVERIFIED (PC-9): how many live at once, five for each player. "The amount of creatures in the game is dependant on the amount of people in
 * the game" (Jagex's guide); in the two recorded games with five and seven players the portals stopped, and went on as others died, at
 * about 25 and 35. A page of 2006 with a figure, or films of small games, would settle it.
 */
const FIRST_OUT = 14;
const OUT_EVERY = 5;
const CREATURES_A_PLAYER = 5;

/** Jagex's guide: "the Void Knight will be healed 60 Hitpoints for every portal destroyed", more than 50 points of damage for the reward, five a repair. */
const KNIGHT_HEALED = 60;
/** "If you do not deal more than 50 points", so 51: but "allowing players of a low combat level to achieve 50 points" (RuneScape wiki, October 2006). */
export const DAMAGE_WANTED = 50;
export const REPAIR_POINTS = 5;
const COINS_A_LEVEL = 10;

const KNIGHTS = ['rs:void_knight', 'rs:void_knight:3783', 'rs:void_knight:3784', 'rs:void_knight:3785'];
export const SQUIRE = 'rs:squire:3781';

/** The screen of the game, and what of it is written: minutes, the knight's hitpoints, one's own damage, and the four portals'. */
const STATUS = 408;
const Child = { TIME: 0, KNIGHT: 1, DAMAGE: 11, PORTALS: [13, 14, 15, 16] };
/** Above 0, the screen puts a cross over the portal's picture. */
const CLOSED_VARBITS = [2226, 2227, 2228, 2229];

const WON_JINGLE = 'rs:jingle_145';
const LOST_JINGLE = 'rs:jingle_144';

export const ORDERS =
    'You must defend the Void Knight while the portals are unsummoned. The ritual takes twenty minutes though, so you can help out by destroying them yourselves! Now GO GO GO!';
/** The Squire's sentences for a game won by the portals (ktlT2JN39RQ, 29 October 2006, 0:14), and lost (recorded, OSRS). */
const DESTROYED = 'Congratulations! You managed to destroy all the portals!';
const AWARDED = "We've awarded you one Void Knight Commendation point.";
const COINS_TOO = 'Please also accept these coins as a reward.';
const KNIGHT_KILLED = 'The Void Knight was killed, another of our Order has fallen and that Island is lost.';

interface Portal {
    data: PortalData;
    npc: Npc;
    destroyed: boolean;
}

export type Ending = 'portals' | 'ritual' | 'lost' | 'deserted';

const games = new Map<Player, PestControlGame>();
export const gameOf = (player: Player): PestControlGame | undefined => games.get(player);
/** Those who were falling as their game ended: what a death costs is asked when it is over, and theirs was in the game. */
const fellAtTheEnd = new WeakSet<Player>();
/** Whether a death now over began in a game that has ended since. Asked once. */
export const fellInAGame = (player: Player): boolean => fellAtTheEnd.delete(player);
/** The server stops as they fall: saved without hitpoints, their next login would have them die an ordinary death, out of any game. */
const savedWhole = (player: Player): void => {
    if (fellInAGame(player)) {
        revive(player);
    }
};
/** The games being played, for the hooks that hear of an NPC. */
const running = new Set<PestControlGame>();
export const gameWith = (npc: Npc): PestControlGame | undefined => [...running].find(game => game.instance === npc.instance);

/** A game: a copy of the island for its players, from the boat's landing to the end. */
export class PestControlGame {
    public readonly instance = new WorldInstance(`pest-control:${activeWorld.currentTick}:${randomBetween(0, 0xffffff)}`);
    public readonly defences = new Defences(this.instance);
    public readonly players = new Map<Player, { damage: number; offLogout: () => void; shown: string }>();
    private readonly creatures = new Map<Npc, Creature>();
    private portals: Portal[] = [];
    private knight!: Npc;
    private squire!: Npc;
    private tick = 0;
    private ended = false;

    private constructor(private readonly startedWith: number) {}

    public static async start(players: Player[]): Promise<PestControlGame> {
        const game = new PestControlGame(players.length);
        running.add(game);
        // The players first: an instance nobody is in is gone, and what stands in it
        players.forEach(player => game.enter(player));
        await game.build();
        players.forEach(player => void game.says(player, ORDERS));
        void game.run().catch(error => {
            logger.error('A game of Pest Control broke off.');
            logger.error(error);
            game.end('deserted');
        });
        return game;
    }

    /** The tick of the game, for tests. */
    public get age(): number {
        return this.tick;
    }

    public get over(): boolean {
        return this.ended;
    }

    public portalsLeft(): Npc[] {
        return this.portals.filter(({ destroyed }) => !destroyed).map(({ npc }) => npc);
    }

    public get voidKnight(): Npc {
        return this.knight;
    }

    public living(): Creature[] {
        return [...this.creatures.values()];
    }

    private enter(player: Player): void {
        player.instance = this.instance;
        player.teleport(this.landingTile());
        player.refreshChunks();
        const leavesWorld = (): void => {
            this.leave(player);
            savedWhole(player);
        };
        this.players.set(player, { damage: 0, shown: '', offLogout: player.onLogout(leavesWorld) });
        games.set(player, this);
        CLOSED_VARBITS.forEach(varbit => setVarbit(player, varbit, 0));
        player.interfaceState.openScreenOverlayWidget(STATUS);
    }

    /** Where the boat put them ashore, and where they come back to when they die. */
    public landingTile(): Position {
        return new Position(randomBetween(landing.x, landing.x + landing.w - 1), randomBetween(landing.y, landing.y + landing.h - 1));
    }

    private async build(): Promise<void> {
        const spawn = (npc: string, tile: Tile, strolls = 0) =>
            activeWorld.spawnNpc(npc, at(tile), 'SOUTH', strolls, this.instance, { respawn: false });
        this.knight = await spawn(KNIGHTS[randomBetween(0, KNIGHTS.length - 1)], knightAt);
        this.squire = await spawn(SQUIRE, squireAt);
        this.portals = [];
        for (const data of PORTALS) {
            this.portals.push({ data, npc: await spawn(data.npc, data.at), destroyed: false });
        }
    }

    private async run(): Promise<void> {
        while (!this.ended) {
            await activeWorld.ticks(1);
            this.tick++;
            for (const player of [...this.players.keys()]) {
                // Gone by some way of their own: a teleport
                if (!inBox(player.position, island)) {
                    this.leave(player, false);
                }
            }
            if (this.players.size === 0) {
                this.end('deserted');
            }
            if (this.ended) {
                return;
            }
            if (this.tick >= RITUAL_TICKS) {
                this.end('ritual');
                return;
            }
            if (this.tick >= FIRST_OUT && (this.tick - FIRST_OUT) % OUT_EVERY === 0) {
                await this.letOut();
            }
            for (const creature of this.creatures.values()) {
                act(creature, this.field, this.tick);
            }
            this.players.forEach((_, player) => this.show(player));
        }
    }

    private get field() {
        return {
            knight: this.knight,
            defences: this.defences,
            around: (tile: Tile, reach: number): Actor[] => [
                ...[...this.players.keys()].filter(player => player.position.level === 0 && tilesApart(player.position, tile) <= reach),
                ...[...this.creatures.keys()].filter(npc => tilesApart(npc.position, tile) <= reach),
                ...this.portalsLeft().filter(({ position: { x, y } }) => tilesApart({ x: x + 1, y: y + 1 }, tile) <= reach + 1),
            ],
        };
    }

    private async letOut(): Promise<void> {
        for (const portal of this.portals) {
            if (portal.destroyed || this.creatures.size >= this.startedWith * CREATURES_A_PLAYER) {
                continue;
            }
            const { npc: key, kind, strength, huntsPlayers } = nextCreature();
            const [dx, dy] = portal.data.spawns[randomBetween(0, portal.data.spawns.length - 1)];
            const tile = { x: portal.data.at.x + dx, y: portal.data.at.y + dy };
            const npc = await activeWorld.spawnNpc(key, at(tile), 'SOUTH', strollsOf(kind), this.instance, { respawn: false });
            this.creatures.set(npc, { npc, kind, strength, huntsPlayers, portal, ready: this.tick + 1 });
        }
    }

    /** What a player did to a creature or a portal, or five for a repair. */
    public credit(player: Player, damage: number): void {
        const record = this.players.get(player);
        if (record) {
            record.damage += damage;
        }
    }

    public damageOf(player: Player): number {
        return this.players.get(player)?.damage ?? 0;
    }

    /** One of the island's begins to die. */
    public dying(npc: Npc): void {
        const creature = this.creatures.get(npc);
        if (creature) {
            this.creatures.delete(npc);
            if (creature.kind === 'splatter') {
                void burst(creature, this.field);
            }
            return;
        }
        const portal = this.portals.find(each => each.npc === npc);
        if (portal && !portal.destroyed) {
            portal.destroyed = true;
            const closed = CLOSED_VARBITS[this.portals.indexOf(portal)];
            this.players.forEach((_, player) => setVarbit(player, closed, 1));
            setHitpoints(this.knight, Math.min(maxHitpointsOf(this.knight), hitpointsOf(this.knight) + KNIGHT_HEALED));
            if (this.portalsLeft().length === 0) {
                this.end('portals');
            }
        } else if (npc === this.knight) {
            this.end('lost');
        }
    }

    private show(player: Player): void {
        const record = this.players.get(player)!;
        const left = Math.max(0, RITUAL_TICKS - this.tick);
        const texts: [child: number, text: string][] = [
            [Child.TIME, `${Math.ceil(left / TICKS_A_MINUTE)} Min`],
            [Child.KNIGHT, String(hitpointsOf(this.knight))],
            [Child.DAMAGE, String(record.damage)],
            ...this.portals.map(({ npc, destroyed }, index): [number, string] => [
                Child.PORTALS[index],
                String(destroyed ? 0 : hitpointsOf(npc)),
            ]),
        ];
        const shown = JSON.stringify(texts);
        if (shown !== record.shown) {
            record.shown = shown;
            texts.forEach(([childId, text]) => player.modifyWidget(STATUS, { childId, text }));
        }
    }

    private says(player: Player, words: string): Promise<boolean> {
        return dialogue([player, { npc: SQUIRE, key: 'squire' }], [squire => [Emote.GENERIC, words]]);
    }

    /** Takes a player out of the game; back to the Outpost, unless they have gone elsewhere already. */
    public leave(player: Player, toOutpost = true): void {
        const record = this.players.get(player);
        if (!record) {
            return;
        }
        this.players.delete(player);
        games.delete(player);
        if (isDying(player)) {
            fellAtTheEnd.add(player);
            player.onLogout(() => savedWhole(player));
        }
        record.offLogout();
        player.interfaceState.closeScreenOverlayWidget(STATUS);
        player.interaction.cancel();
        player.instance = activeWorld.globalInstance;
        player.updateFlags.mapRegionUpdateRequired = true;
        player.refreshChunks();
        if (toOutpost) {
            player.teleport(at(lander.outside));
        }
    }

    public end(ending: Ending): void {
        if (this.ended) {
            return;
        }
        this.ended = true;
        running.delete(this);
        for (const [player, { damage }] of [...this.players]) {
            this.leave(player);
            if (ending === 'deserted') {
                continue;
            }
            // One who is falling is made whole by their death's end; what they did for the game counts all the same
            if (!isDying(player)) {
                setHitpoints(player, maxHitpointsOf(player));
                setSpecialEnergy(player, FULL_SPECIAL_ENERGY);
                player.setRunEnergy(FULL_RUN_ENERGY);
            }
            player.music.jingle(ending === 'lost' ? LOST_JINGLE : WON_JINGLE);
            const said = this.outcomeFor(player, ending, damage);
            if (said.length > 0) {
                void this.says(player, said.join(' '));
            }
        }
        for (const npc of [this.knight, this.squire, ...this.portals.map(portal => portal.npc), ...this.creatures.keys()]) {
            if (npc?.exists) {
                npc.despawn();
            }
        }
        this.creatures.clear();
    }

    /**
     * What the Squire tells them, and what they are given with it.
     *
     * UNVERIFIED (PC-16, PC-17): what he says of a ritual finished, and to one who did too little for a point: no source has either, so he says
     * those of his sentences that hold, or nothing. Films of 2006 of them would settle it.
     */
    private outcomeFor(player: Player, ending: Ending, damage: number): string[] {
        if (ending === 'lost') {
            return [KNIGHT_KILLED];
        }
        const said = ending === 'portals' ? [DESTROYED] : [];
        if (damage < DAMAGE_WANTED) {
            return said;
        }
        addPoint(player);
        said.push(AWARDED);
        if (ending === 'portals') {
            giveOrDrop(player, { itemId: gameId('rs:coins'), amount: player.skills.getCombatLevel() * COINS_A_LEVEL });
            said.push(COINS_TOO);
        }
        return said;
    }
}

export const isPest = (npc: Npc): boolean => kindOf(npc.key) !== undefined || PORTALS.some(portal => portal.npc === npc.key);
