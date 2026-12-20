import { widgets } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * How a hit meets what the player has open or under way (hits.ts queueHit). A ranged attack closes the player's bank
 * as it is thrown, before it lands, as the game's damage queue does; a ring of recoil's return blow waits for the bank
 * to close instead, a normal queue script as OSRS has it; an attack landing on a player casting the home teleport
 * breaks the cast. The players here don't fight back: a player's own retaliation interrupts their weak scripts, which
 * would break the teleport whatever the hit did.
 */
const AT = { x: 3222, y: 3218 };
const BANK = widgets.bank.screenWidget.widgetId;
const TROLL_THROW = 1142;

const screenOf = async (player: PlayerChannel): Promise<unknown> => ((await player.look(1)).interfaces as { screen: unknown }).screen;
const openBank = (me: Player): void => {
    me.interfaceState.openWidget(BANK, { slot: 'screen', multi: true });
};

describe('a ranged attack on a player with the bank open', () => {
    let scene: Scene;
    const screens = new Map<number, unknown>();
    const seen: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 263 });
        scene.placePlayer({ at: AT, skills: { defence: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const troll = await scene.spawnNpc('rs:thrower_troll', { x: AT.x + 7, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        openBank(me);
        await time.advance(1);
        screens.set(time.tick, await screenOf(player));
        turnOn(troll as Npc, me);
        for (let i = 0; i < 6; i++) {
            const step = await time.advance(1);
            seen.push(...step.observations);
            screens.set(step.tick, await screenOf(player));
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('closes the bank as the troll throws, before the rock lands', () => {
        const thrown = seen.find(o => o.type === 'npc.animation' && o.animation === TROLL_THROW)!.tick;
        const landed = seen.find(o => o.type === 'self.hit')!.tick;
        expect(landed).toBeGreaterThan(thrown);
        expect(screens.get(thrown - 1)).toBe(BANK);
        expect(screens.get(thrown)).toBeNull();
    });
});

describe("a ring of recoil's return blow on a player with the bank open", () => {
    let scene: Scene;
    let openWhileWaiting: unknown;
    let hitsWhileOpen: Observation[];
    let hitsAfter: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 269 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99 } });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        openBank(me);
        await time.advance(1);
        // As ring-of-recoil.plugin.ts returns it to whoever struck the wearer
        dealDamage(me, { damage: 3, recoil: true });
        hitsWhileOpen = (await time.advance(3)).observations.filter(o => o.type === 'self.hit');
        openWhileWaiting = await screenOf(player);
        me.interfaceState.closeAllSlots();
        hitsAfter = (await time.advance(2)).observations.filter(o => o.type === 'self.hit');
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves the bank open, and lands once it is closed', () => {
        expect(openWhileWaiting).toBe(BANK);
        expect(hitsWhileOpen).toEqual([]);
        expect(hitsAfter.map(o => Number(o.damage))).toEqual([3]);
    });
});

/**
 * The home teleport (22 ticks, to Lumbridge) cast in Varrock's square: left alone it arrives; a goblin's blow landing
 * on the player mid-cast breaks it and the player stays.
 */
const SPELLBOOK = 192;
const HOME_TELEPORT = 591;
const VARROCK = { x: 3212, y: 3424 };

describe.each([
    ['left alone', false],
    ['attacked mid-cast', true],
])('the home teleport, %s', (_name, attacked) => {
    let scene: Scene;
    let time: Lockstep;
    let struck: Observation[];
    let ended: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 271 });
        scene.placePlayer({ at: VARROCK, skills: { defence: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const goblin = await scene.spawnNpc('rs:goblin', { x: VARROCK.x + 1, y: VARROCK.y }, 'WEST', { respawn: false });
        let player: PlayerChannel;
        ({ player, time } = await scene.begin());
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | HOME_TELEPORT}`);
        await time.advance(5);
        if (attacked) {
            turnOn(goblin as Npc, scene.world.findPlayer(scene.username)!);
        }
        struck = (await time.advance(25)).observations.filter(o => o.type === 'self.hit');
        ended = scene.truth().player.position;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(attacked ? 'is broken by the blow, and the player stays' : 'takes the player home', () => {
        const stayed = Math.abs(ended.x - VARROCK.x) <= 1 && Math.abs(ended.y - VARROCK.y) <= 1;
        if (attacked) {
            expect(struck.length).toBeGreaterThan(0);
            expect(stayed).toBe(true);
        } else {
            expect(struck).toEqual([]);
            expect(stayed).toBe(false);
        }
    });
});
