import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { type BossFight, type BossOutcome, startBossFight } from '@plugins/bosses/boss-fight';
import { dealDamage, queueHit } from '@plugins/combat/core/hits';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A boss fight holds its player in the arena: walking out stops at its edge, a teleport spell is refused before the
 * runes go, a teleport some plugin tries is refused, and so is the logout button. Beating the boss lets go, and a
 * death ends the fight. The same hold works in the shared world without an arena: a courtyard whose door the player
 * can open, but not walk out through, until the hold is released.
 */
describe('an encounter hold', () => {
    const START = { x: 2758, y: 3496 };
    const HOLD_MESSAGE = "You can't leave until the fight is over.";
    const SPELLBOOK = 192;
    const VARROCK_TELEPORT = 12;
    const MAGIC_TAB = 6;
    const LOGOUT_TAB = 10;
    const LOGOUT_BUTTON = 'widget:' + ((182 << 16) | 6);
    const HALL_DOOR = 1519;
    // The courtyard, and the row of the hall's doorway: the door stands on that row's north edge
    const COURTYARD = { x: 2753, y: 3494, w: 11, h: 10, level: 0 };
    const COURTYARD_MESSAGE = 'The knights bar the way.';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const chat: string[] = [];

    const owner = () => scene.world.findPlayer(scene.username)!;
    const advance = async (ticks: number) => {
        const { observations } = await time.advance(ticks);
        chat.push(
            ...observations
                .filter((o: Observation) => o.type === 'message.ReceiveChatboxMessage')
                .map(o => String((o as { message?: unknown }).message)),
        );
    };
    const runes = () =>
        owner()
            .inventory.items.filter(item => item !== null)
            .reduce((sum, item) => sum + item!.amount, 0);

    const fight = async (): Promise<{ fight: BossFight; outcome: { value?: BossOutcome } }> => {
        const starting = startBossFight(owner(), 'boss:false_knight');
        await advance(12);
        const started = await starting;
        const outcome: { value?: BossOutcome } = {};
        started.outcome.then(value => (outcome.value = value));
        return { fight: started, outcome };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        const rune = (key: string, amount: number) => ({ itemId: findItem(key)!.gameId, amount });
        scene.placePlayer({
            at: START,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 99 },
            // Fighting back would turn the walk out into a fight
            settings: { autoRetaliateEnabled: false },
            inventory: [rune('rs:law_rune', 5), rune('rs:fire_rune', 5), rune('rs:air_rune', 15)],
        });
        ({ player, time } = await scene.begin());

        // The fight, held
        const { fight: first, outcome: firstOutcome } = await fight();
        const bounds = first.arena.bounds;
        seen.heldInFight = owner().lock.has('encounter');

        chat.length = 0;
        // The courtyard's way out is south, through the gap in its south wall
        await player.walkTo(START.x, bounds.y - 3);
        await advance(16);
        seen.walkedTo = { x: owner().position.x, y: owner().position.y };
        seen.walkEdgeY = bounds.y;
        seen.arenaOpenAfterWalk = first.arena.open;
        seen.walkChat = [...chat];

        chat.length = 0;
        const runesBefore = runes();
        await player.openTab(MAGIC_TAB);
        await advance(2);
        await player.click(`widget:${(SPELLBOOK << 16) | VARROCK_TELEPORT}`);
        await advance(6);
        seen.runesSpent = runesBefore - runes();
        seen.afterSpell = first.arena.open && owner().arena === first.arena;
        seen.spellChat = [...chat];

        seen.pluginTeleport = owner().teleport(new Position(3212, 3424, 0));
        seen.afterPluginTeleport = first.arena.open;

        chat.length = 0;
        await player.openTab(LOGOUT_TAB);
        await advance(2);
        await player.click(LOGOUT_BUTTON);
        await advance(2);
        seen.logoutChat = [...chat];
        seen.stillOnline = scene.world.findPlayer(scene.username) !== null;

        // Beaten: the hold lets go, and the player is back where the fight began
        for (let blow = 0; blow < 10 && first.boss.exists; blow++) {
            dealDamage(first.boss, { damage: 200, source: owner() });
            await advance(2);
        }
        for (let tick = 0; tick < 20 && firstOutcome.value === undefined; tick++) {
            await advance(1);
        }
        seen.firstOutcome = firstOutcome.value;
        seen.heldAfterWin = owner().lock.locked;
        seen.backAfterWin = { x: owner().position.x, y: owner().position.y };
        seen.teleportAfterWin = owner().teleport(new Position(START.x, START.y + 1, 0));
        await advance(3);

        // Died: the fight is over, and so is the hold
        const { outcome: secondOutcome } = await fight();
        queueHit(owner(), { source: null, damage: 250, kind: 'hit', delay: 0 });
        for (let tick = 0; tick < 20 && secondOutcome.value === undefined; tick++) {
            await advance(1);
        }
        seen.secondOutcome = secondOutcome.value;
        seen.heldAfterDeath = owner().lock.locked;

        // The shared world: a courtyard the player may not leave, whose door still opens
        owner().teleport(new Position(2758, 3501, 0));
        await advance(3);
        const hold = owner().lock.hold('encounter', { bounds: COURTYARD, message: COURTYARD_MESSAGE });
        const door = (await player.look(4)).entities.find(e => e.type === 'object' && e.id === HALL_DOOR);
        await player.click(door!.ref, 'Open');
        await advance(4);
        seen.doorOpened = !(await player.look(4)).entities.some(
            e => e.type === 'object' && e.id === HALL_DOOR && e.at.x === 2758 && e.at.y === 3503,
        );
        chat.length = 0;
        await player.walkTo(2758, 3506);
        await advance(8);
        seen.heldInCourtyard = { x: owner().position.x, y: owner().position.y };
        seen.courtyardChat = [...chat];
        hold.release();
        await player.walkTo(2758, 3506);
        await advance(8);
        seen.leftCourtyard = { x: owner().position.x, y: owner().position.y };
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('holds the player for the fight', () => {
        expect(seen.heldInFight).toBe(true);
    });

    it('stops a walk out at the edge of the arena rather than bouncing the player back', () => {
        expect((seen.walkedTo as { y: number }).y).toBe(seen.walkEdgeY);
        expect(seen.arenaOpenAfterWalk).toBe(true);
        expect(seen.walkChat).toContain(HOLD_MESSAGE);
    });

    it('refuses a teleport spell before the runes go', () => {
        expect(seen.runesSpent).toBe(0);
        expect(seen.afterSpell).toBe(true);
        expect(seen.spellChat).toContain(HOLD_MESSAGE);
    });

    it('refuses a teleport any plugin tries', () => {
        expect(seen.pluginTeleport).toBe(false);
        expect(seen.afterPluginTeleport).toBe(true);
    });

    it('refuses the logout button', () => {
        expect(seen.logoutChat).toContain(HOLD_MESSAGE);
        expect(seen.stillOnline).toBe(true);
    });

    it('lets go when the boss is beaten', () => {
        expect(seen.firstOutcome).toBe('won');
        expect(seen.heldAfterWin).toBe(false);
        expect(seen.backAfterWin).toEqual(START);
        expect(seen.teleportAfterWin).toBe(true);
    });

    it('ends with a death', () => {
        expect(seen.secondOutcome).toBe('died');
        expect(seen.heldAfterDeath).toBe(false);
    });

    it('holds a player in the shared world too: the door opens, but they cannot walk out through it', () => {
        expect(seen.doorOpened).toBe(true);
        expect((seen.heldInCourtyard as { y: number }).y).toBeLessThanOrEqual(COURTYARD.y + COURTYARD.h - 1);
        expect(seen.courtyardChat).toContain(COURTYARD_MESSAGE);
        expect(seen.leftCourtyard).toEqual({ x: 2758, y: 3506 });
    });
});
