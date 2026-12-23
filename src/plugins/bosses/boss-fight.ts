import { findItem } from '@engine/config/config-handler';
import { fadeIn, fadeOut, setDarkness } from '@engine/interface/fade';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Hold } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { type Arena, type ArenaCloseReason, openArena } from '@engine/world/arena';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import type { MusicHold } from '@engine/world/sound/player-music';
import { setPhase } from '@plugins/combat/core/boss';
import { hitpointsOf, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { SPELL, fireProjectile, flightTicks } from '@plugins/combat/core/projectiles';
import { turnOn } from '@plugins/combat/core/turn-on';
import { findBoss } from './boss-registry';
import type { BossDefinition, Hazard, Phase, Special } from './boss-schema';

/**
 * How a boss fight ended: the boss beaten, the player dead, or the player gone from the arena another way.
 */
export type BossOutcome = 'won' | 'died' | 'left';

export interface BossFight {
    readonly id: string;
    readonly definition: BossDefinition;
    readonly arena: Arena;
    readonly boss: Npc;
    /** The index of the phase now playing. */
    readonly phase: number;
    /** Settles once the fight is over and, when it was won, the player is back in the shared world. */
    readonly outcome: Promise<BossOutcome>;
}

export interface BossFightOptions {
    /** The arena's middle; the player's tile when absent. */
    around?: Position;
    /** Fade out before the arena and in after it, and the same on the way back. True when absent. */
    fade?: boolean;
    /**
     * Runs in the open arena, the player held in it, before the boss appears: an opening cutscene (Delrith summoned at
     * the stone circle). The boss spawns, and the fight starts, when it settles.
     */
    before?: (arena: Arena) => Promise<void>;
}

// What a held player is told when they try to leave a boss's arena, unless the boss says otherwise
const HOLD_MESSAGE = "You can't leave until the fight is over.";
// How long the beaten boss's arena stays open before the player is brought back
const AFTER_VICTORY_TICKS = 3;
// How close to the player the hazards of a phase land when they target the arena
const ARENA_HAZARD_RADIUS = 4;
// How often a phase's darkness is looked at again, for a candle lit in the middle of it
const DARKNESS_CHECK_TICKS = 2;

const fights = new Map<string, Fight>();

/**
 * The fight that a boss NPC belongs to, if any: how the plugin's hooks find it.
 */
export const fightOf = (npc: Npc): Fight | undefined => fights.get(npc.uuid);

class Fight implements BossFight {
    public phase = -1;
    public readonly outcome: Promise<BossOutcome>;
    private settle!: (outcome: BossOutcome) => void;
    private over = false;
    // Bumped on every phase change, so the last phase's loops stop
    private generation = 0;
    private readonly adds: Npc[] = [];
    // The boss's attacks so far in this phase, which decide when a special comes round
    private attacksInPhase = 0;

    public constructor(
        public readonly id: string,
        public readonly definition: BossDefinition,
        public readonly player: Player,
        public readonly arena: Arena,
        public readonly boss: Npc,
        private readonly fade: boolean,
        private readonly hold: Hold | null,
        private music: MusicHold | null,
    ) {
        this.outcome = new Promise(resolve => (this.settle = resolve));
        arena.onClose(reason => {
            if (!this.over) {
                this.end(reason === 'death' ? 'died' : 'left');
            }
        });
    }

    /**
     * Moves to the phase that the boss's hitpoints have reached, playing each phase passed on the way.
     */
    public checkPhase(): void {
        if (this.over) {
            return;
        }
        const percent = (hitpointsOf(this.boss) / maxHitpointsOf(this.boss)) * 100;
        const phases = this.definition.phases;
        while (this.phase + 1 < phases.length && percent <= phases[this.phase + 1].from) {
            this.enter(this.phase + 1);
        }
    }

    /** From the first phase: the boss turns on the player, unless it is one that strolls and waits to be struck. */
    public begin(): void {
        this.enter(0);
        if (this.definition.strolls === undefined) {
            turnOn(this.boss, this.player);
        }
    }

    public enter(index: number): void {
        this.phase = index;
        this.attacksInPhase = 0;
        const generation = ++this.generation;
        const phase = this.definition.phases[index];
        if (phase.as && index > 0) {
            setPhase(this.boss, phase.as, { keepHitpoints: phase.keepHitpoints });
        }
        if (phase.shout) {
            this.boss.say(phase.shout);
        }
        if (phase.music) {
            if (this.music) {
                this.music.change(phase.music);
            } else {
                this.music = this.player.music.hold(phase.music);
            }
        }
        if (phase.darkness) {
            this.watchDarkness(phase, generation);
        }
        for (const hazard of phase.hazards) {
            this.runHazard(hazard, generation);
        }
        for (const add of phase.adds) {
            this.spawnAdds(add.npc, add.count);
        }
    }

    /**
     * The boss's hitpoints are gone: its last line, said while it is still standing, and the phases stop.
     */
    public defeated(): void {
        if (this.over) {
            return;
        }
        this.generation++;
        if (this.definition.defeated) {
            this.boss.say(this.definition.defeated);
        }
    }

    /**
     * The boss has died: the arena closes and the player is back where they started.
     */
    public async won(): Promise<void> {
        if (this.over) {
            return;
        }
        this.over = true;
        this.generation++;
        // The victory jingle as the boss falls; the area's song is sent at once too, and the client plays it when the
        // jingle is over
        if (this.definition.victoryJingle) {
            this.player.music.jingle(this.definition.victoryJingle);
        }
        this.releaseMusic();
        for (const add of this.adds) {
            if (add.exists) {
                add.despawn();
            }
        }
        await activeWorld.ticks(AFTER_VICTORY_TICKS);
        if (this.fade && this.arena.open) {
            await fadeOut(this.player);
        }
        // Won: the player may leave, and closing the arena takes them back
        this.hold?.release();
        this.arena.close();
        setDarkness(this.player, 0);
        if (this.fade) {
            await fadeIn(this.player);
        }
        fights.delete(this.boss.uuid);
        this.settle('won');
    }

    /**
     * The special the boss's turn becomes, if one comes round on this attack: counted per phase, the first of the
     * phase's specials whose turn it is.
     */
    public special(target: Actor): { perform: () => Promise<void>; speed?: number } | null {
        if (this.over || this.phase < 0) {
            return null;
        }
        this.attacksInPhase++;
        const special = this.definition.phases[this.phase].specials.find(candidate => this.attacksInPhase % candidate.every === 0);
        if (!special) {
            return null;
        }
        const generation = this.generation;
        return { perform: () => this.perform(special, target, generation), speed: special.speed };
    }

    private async perform(special: Special, target: Actor, generation: number): Promise<void> {
        const boss = this.boss;
        if (special.shout) {
            boss.say(special.shout);
        }
        if (special.animation !== undefined) {
            boss.playAnimation(special.animation);
        }
        if (special.graphic !== undefined) {
            boss.playGraphics({ id: special.graphic, delay: 0, height: 100 });
        }
        const [least, most] = special.damage;
        const damage = least + Math.floor(random() * (most - least + 1));

        if (special.slam) {
            const { radius, warnGraphic, warning } = special.slam;
            const at = boss.position;
            for (let dx = -radius; dx <= radius; dx++) {
                for (let dy = -radius; dy <= radius; dy++) {
                    if (dx !== 0 || dy !== 0) {
                        this.arena.instance.playGraphic(new Position(at.x + dx, at.y + dy, at.level), warnGraphic);
                    }
                }
            }
            await activeWorld.ticks(warning);
            const near = Math.max(Math.abs(target.position.x - boss.position.x), Math.abs(target.position.y - boss.position.y)) <= radius;
            if (!this.live(generation) || !near) {
                return;
            }
            if (special.targetGraphic !== undefined) {
                target.playGraphics({ id: special.targetGraphic, delay: 0, height: 100 });
            }
            dealDamage(target, { damage, source: boss });
            return;
        }

        // A special's projectile flies as a spell does; its graphic shows as it lands, its hit in the flight's
        // whole ticks, as an NPC's spell
        let landing = 0;
        if (special.projectile !== undefined) {
            const distance = Math.max(Math.abs(target.position.x - boss.position.x), Math.abs(target.position.y - boss.position.y));
            landing = fireProjectile(boss, target, special.projectile, distance, SPELL);
        }
        if (special.targetGraphic !== undefined) {
            target.playGraphics({ id: special.targetGraphic, delay: landing, height: 100 });
        }
        dealDamage(target, { damage, source: boss, delay: flightTicks(landing) });
    }

    /** The arena closed before the boss came out (during the opening): the fight is over before it began. */
    public closedBeforeStart(reason: ArenaCloseReason): void {
        if (this.boss.exists) {
            this.boss.despawn();
        }
        this.end(reason === 'death' ? 'died' : 'left');
    }

    private end(outcome: BossOutcome): void {
        this.over = true;
        this.generation++;
        this.hold?.release();
        this.releaseMusic();
        setDarkness(this.player, 0);
        fights.delete(this.boss.uuid);
        this.settle(outcome);
    }

    private releaseMusic(): void {
        this.music?.release();
        this.music = null;
    }

    private live(generation: number): boolean {
        return !this.over && generation === this.generation && this.arena.open;
    }

    private watchDarkness(phase: Phase, generation: number): void {
        const darkness = phase.darkness!;
        const apply = (): void => {
            const lessened = darkness.lessenedBy.filter(key => {
                const item = findItem(key);
                return item !== null && this.player.hasItemOnPerson(item.gameId);
            }).length;
            setDarkness(this.player, Math.max(0, darkness.level - lessened) as 0 | 1 | 2 | 3 | 4);
        };
        apply();
        const watch = async (): Promise<void> => {
            while (this.live(generation)) {
                await activeWorld.ticks(DARKNESS_CHECK_TICKS);
                if (this.live(generation)) {
                    apply();
                }
            }
        };
        void watch();
    }

    private runHazard(hazard: Hazard, generation: number): void {
        const loop = async (): Promise<void> => {
            while (this.live(generation)) {
                await activeWorld.ticks(hazard.every);
                if (!this.live(generation)) {
                    return;
                }
                const tiles = this.hazardTiles(hazard);
                for (const tile of tiles) {
                    this.arena.instance.playGraphic(tile, hazard.warnGraphic);
                }
                if (hazard.message) {
                    this.player.sendMessage(hazard.message);
                }
                await activeWorld.ticks(hazard.warning);
                if (!this.live(generation)) {
                    return;
                }
                for (const tile of tiles) {
                    this.arena.instance.playGraphic(tile, hazard.impactGraphic);
                }
                if (tiles.some(tile => tile.equals(this.player.position))) {
                    const [least, most] = hazard.damage;
                    const damage = least + Math.floor(random() * (most - least + 1));
                    dealDamage(this.player, { damage });
                }
            }
        };
        void loop();
    }

    /**
     * The tiles a hazard marks: the player's own, the player's and the ring around it, or tiles near the player
     * anywhere in the arena.
     */
    private hazardTiles(hazard: Hazard): Position[] {
        const at = this.player.position;
        if (hazard.target === 'player') {
            return [at.copy()];
        }
        const candidates: Position[] = [];
        const reach = hazard.target === 'around-player' ? 1 : ARENA_HAZARD_RADIUS;
        for (let dx = -reach; dx <= reach; dx++) {
            for (let dy = -reach; dy <= reach; dy++) {
                const tile = new Position(at.x + dx, at.y + dy, at.level);
                if (areaContains(this.arena.bounds, tile)) {
                    candidates.push(tile);
                }
            }
        }
        const chosen: Position[] = hazard.target === 'around-player' ? [at.copy()] : [];
        while (chosen.length < hazard.tiles && candidates.length) {
            const [tile] = candidates.splice(Math.floor(random() * candidates.length), 1);
            if (!chosen.some(other => other.equals(tile))) {
                chosen.push(tile);
            }
        }
        return chosen;
    }

    private spawnAdds(npc: string, count: number): void {
        for (let i = 0; i < count; i++) {
            const at = new Position(
                this.boss.position.x + (i % 2 === 0 ? 1 : -1),
                this.boss.position.y + Math.floor(i / 2) + 1,
                this.boss.position.level,
            );
            void activeWorld.spawnNpc(npc, at, 'SOUTH', 0, this.arena.instance, { respawn: false }).then(add => {
                this.adds.push(add);
                if (this.over) {
                    add.despawn();
                    return;
                }
                turnOn(add, this.player);
            });
        }
    }
}

/**
 * Fights a boss from `data/config/bosses` in an arena of the player's own: fades out, opens the arena (sealed if the
 * boss says so), spawns the boss there, fades in, plays the first phase and sets the boss on the player. The later
 * phases play as its hitpoints fall. The fight ends when the boss dies (the arena then closes and the player is
 * back where they started), when the player dies, or when the player leaves the arena.
 */
export const startBossFight = async (player: Player, id: string, options: BossFightOptions = {}): Promise<BossFight> => {
    const definition = findBoss(id);
    if (!definition) {
        throw new Error(`No boss ${id}.`);
    }
    const fade = options.fade ?? true;
    // The fight's song starts as the screen goes dark (a cutscene before it may already be playing it)
    const music = definition.music ? player.music.hold(definition.music) : null;
    if (fade) {
        await fadeOut(player);
    }
    const around = options.around ?? player.position.copy();
    const arena = openArena(player, {
        around,
        radiusChunks: definition.arena.radiusChunks,
        sealed: definition.arena.sealed,
        keeper: definition.keeper,
        death: definition.death,
    });
    // Held in the arena until the fight is over: no walking, teleporting or logging out of it
    const hold = definition.arena.hold
        ? player.lock.hold('encounter', { bounds: arena.bounds, message: definition.holdMessage ?? HOLD_MESSAGE })
        : null;
    if (fade) {
        // The opening plays in the light; the fight then starts without a second fade
        if (options.before) {
            await fadeIn(player);
        }
    }
    // A death or logout in the opening closes the arena before the fight exists to hear it
    let closedEarly: ArenaCloseReason | null = null;
    arena.onClose(reason => {
        closedEarly ??= reason;
    });
    if (options.before) {
        await options.before(arena);
    }
    const at = new Position(around.x + definition.spawn.dx, around.y + definition.spawn.dy, around.level);
    const boss = await activeWorld.spawnNpc(definition.npc, at, 'WEST', definition.strolls ?? 0, arena.instance, {
        respawn: false,
    });
    const fight = new Fight(id, definition, player, arena, boss, fade, hold, music);
    fights.set(boss.uuid, fight);
    if (closedEarly) {
        fight.closedBeforeStart(closedEarly);
        return fight;
    }
    if (fade && !options.before) {
        await fadeIn(player);
    }
    fight.begin();
    return fight;
};
