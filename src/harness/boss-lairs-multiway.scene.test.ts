import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The lairs of the Dagannoth Kings and the Giant Mole are multi-way (data/config/combat-areas.json). Jagex's manual of 2 November
 * 2006: "They are located in a multicombat area and hence all three can attack you at the same time" (2595), and of the mole "It is
 * wise to take a team, and split up to combat him as he appears throughout the area" (2749).
 */
const ELSEWHERE = { x: 3222, y: 3218 };
const ALL = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, hitpoints: 99 };
const ICE_BARRAGE = `widget:${(193 << 16) | 35}`;
const MAGIC_TAB = 6;
/** A lit bullseye lantern, which the Giant Mole's mud does not put out: nobody fights in her lair without a light. */
const LANTERN = 4550;
const RUNES = [560, 565, 555].map(itemId => ({ itemId, amount: 100 }));
const REFUSALS = ["I'm already under attack.", 'Someone else is fighting that.'];

const npcOf = (key: string): Npc => activeWorld.npcList.find(npc => npc?.exists && npc.key === key) as Npc;
const targetOf = (actor: Npc | Player) => combatStateOf(actor).target;
const said = (seen: Observation[]): string[] =>
    seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));

describe.each([
    ['the Dagannoth Kings', { boss: 'rs:dagannoth_rex', at: { x: 2910, y: 4447 }, also: ['prime', 'supreme'] }],
    ['the Giant Mole', { boss: 'rs:giant_mole', at: { x: 1757, y: 5189 }, also: [] }],
])('the lair of %s', (_name, { boss, at, also }) => {
    let scene: Scene;
    let time: Lockstep;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let me: Player;
    let other: Player;
    let her: Npc;
    let next: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 921, leaveOutNpcSpawns: [] });
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at, skills: ALL, inventory: [...RUNES, LANTERN], equipment: { main_hand: 4675 }, settings });
        scene.placeSecondPlayer({ at: ELSEWHERE, skills: ALL, inventory: [LANTERN], equipment: { main_hand: 1333 }, settings });
        next = await scene.spawnNpc('rs:black_knight', { x: at.x + 2, y: at.y - 5 }, 'WEST', { respawn: false });
        const begun = await scene.begin();
        [player, second, time] = [begun.player, begun.second!, begun.time];
        me = scene.world.findPlayer(scene.username)!;
        other = scene.world.findPlayer(scene.secondUsername)!;
        for (const each of [me, other]) {
            each.skills.setLevel('hitpoints', 5000);
        }
        her = npcOf(boss);
        // Where the client shows her: the mole roams her lair, and how far she has gone by the first click is the dice's
        if (!also.length) {
            her.movementRadius = 0;
            her.teleport(new Position(at.x + 2, at.y));
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is multi-way ground, and all that hunt in it come for one player', async () => {
        await time.advance(12);
        expect(inMultiwayArea(me.position)).toBe(true);
        const hunters = also.length ? [her, ...also.map(king => npcOf(`rs:dagannoth_${king}`))] : [];
        expect(hunters.map(king => targetOf(king) === me)).toEqual(hunters.map(() => true));
    });

    it('lets a second player strike what the first is fighting', async () => {
        await player.click(`npc:${her.worldIndex}`, 'Attack');
        await time.advance(4);
        other.teleport(new Position(me.position.x, me.position.y - 1));
        await time.advance(3);
        await second.click(`npc:${her.worldIndex}`, 'Attack');
        const seen = (await time.advance(8)).observations;
        expect([targetOf(me), targetOf(other)].map(target => target === her)).toEqual([true, true]);
        expect([me, other].map(each => combatStateOf(her).attackers.has(each))).toEqual([true, true]);
        expect(said(seen).filter(line => REFUSALS.includes(line))).toEqual([]);
    });

    it('has a barrage strike the one beside its target too', async () => {
        next.teleport(new Position(her.position.x, her.position.y - 1));
        for (const npc of [her, next]) {
            npc.movementRadius = 0;
        }
        setHitpoints(next, 5000);
        // Whether it reaches her, not whether she withstands it: the mole does six times out of seven
        her.skills.setLevel('magic', 1);
        setSpellbook(me, 'ancient');
        // Nobody but the caster strikes anything, and until neither of the two is missed
        other.interaction.cancel();
        const struck = new Set<unknown>();
        for (let cast = 0; cast < 6 && struck.size < 2; cast++) {
            await player.openTab(MAGIC_TAB);
            await time.advance(1);
            await player.click(ICE_BARRAGE);
            await player.click(`npc:${next.worldIndex}`, 'Cast');
            const seen = (await time.advance(9)).observations;
            seen.filter(({ type }) => type === 'npc.hit').forEach(({ index }) => struck.add(index));
        }
        expect([next, her].map(npc => struck.has(npc.worldIndex))).toEqual([true, true]);
    });

    if (boss === 'rs:giant_mole') {
        it('has her dig away from both who fight her, and either may find her again', async () => {
            await player.click(`npc:${her.worldIndex}`, 'Attack');
            await second.click(`npc:${her.worldIndex}`, 'Attack');
            await time.advance(3);
            expect([targetOf(me), targetOf(other)].map(target => target === her)).toEqual([true, true]);
            const from = her.position.copy();
            for (let blow = 0; blow < 60 && from.distanceBetween(her.position) < 10; blow++) {
                setHitpoints(her, 90);
                queueHit(her, { source: other, damage: 1, kind: 'hit', combatType: 'melee', delay: 0 });
                await time.advance(1);
            }
            expect(from.distanceBetween(her.position)).toBeGreaterThan(10);
            expect([me, other, her].map(actor => actor.interaction.active)).toEqual([false, false, false]);
            await time.advance(3);
            setHitpoints(her, 200);
            other.teleport(new Position(her.position.x - 1, her.position.y));
            await time.advance(2);
            await second.click(`npc:${her.worldIndex}`, 'Attack');
            await time.advance(4);
            expect(targetOf(other) === her && targetOf(her) === other).toBe(true);
        });
    }
});
