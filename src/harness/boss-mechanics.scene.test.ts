import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import type { BossFight, BossOutcome } from '@plugins/bosses/boss-fight';
import { startBossFight } from '@plugins/bosses/boss-fight';
import { itemsHeldBy } from '@plugins/world/held-items';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { findNpc } from '@engine/config/config-handler';

const chatOf = (observations: Observation[]) =>
    observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String((o as { message?: unknown }).message));
const shoutsOf = (observations: Observation[]) =>
    observations.filter(o => o.type === 'npc.chat').map(o => String((o as { text?: unknown }).text));

/**
 * Dying to a boss in an arena: the player comes back where the fight began, keeps their three priciest things, and
 * the rest is not on any floor but with the boss's keeper, Sir Kay, who hands it back when the player talks to him.
 */
describe('dying to a boss', () => {
    const START = { x: 2758, y: 3494 };
    // Six things to carry, by value: the three priciest are kept, as in any death
    const CARRIED = [1351, 1265, 590, 1925, 1931, 1735];
    const WEAKLING = { attack: 1, strength: 1, defence: 1, hitpoints: 10 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let outcome: BossOutcome | undefined;
    let respawnedAt: { x: number; y: number };
    let packAfterDeath: number[];
    let heldBySirKay: number[];
    let groundItemsNearby: number;
    let reclaimChat: string[];
    let packAfterReclaim: number[];
    let heldAfterReclaim: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: START, skills: WEAKLING, inventory: CARRIED });
        ({ player, time } = await scene.begin());
        const owner = scene.world.findPlayer(scene.username)!;

        const starting = startBossFight(owner, 'boss:sir_mordred');
        await time.advance(12);
        const fight: BossFight = await starting;
        fight.outcome.then(result => (outcome = result));
        for (let tick = 0; tick < 200 && outcome === undefined; tick++) {
            await time.advance(1);
        }
        await time.advance(3);

        respawnedAt = { x: owner.position.x, y: owner.position.y };
        packAfterDeath = owner.inventory.items.filter(item => item).map(item => item!.itemId);
        heldBySirKay = itemsHeldBy(owner, 'rs:sir_kay').map(item => item.itemId);
        groundItemsNearby = (await player.look(10)).groundItems.length;

        // Sir Kay stands in the courtyard; talking to him hands the rest back
        const kay = activeWorld.npcList.find(npc => npc && npc.key === 'rs:sir_kay' && npc.instanceId === owner.instance.instanceId)!;
        owner.teleport(new Position(kay.position.x, kay.position.y - 1, 0));
        await time.advance(4);
        const kayRef = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.index === kay.worldIndex)!.ref;
        await player.click(kayRef, 'Talk-to');
        reclaimChat = chatOf((await time.advance(6)).observations);
        packAfterReclaim = owner.inventory.items.filter(item => item).map(item => item!.itemId);
        heldAfterReclaim = itemsHeldBy(owner, 'rs:sir_kay').length;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('ends in the player dying', () => {
        expect(outcome).toBe('died');
    });

    it('brings the player back where the fight began', () => {
        expect(respawnedAt).toEqual(START);
    });

    it('keeps three things and leaves nothing on the floor', () => {
        expect(packAfterDeath).toHaveLength(3);
        expect(groundItemsNearby).toBe(0);
    });

    it('leaves the rest with Sir Kay', () => {
        expect(heldBySirKay.sort()).toEqual(CARRIED.filter(id => !packAfterDeath.includes(id)).sort());
    });

    it('has Sir Kay hand it back', () => {
        expect(reclaimChat).toContain('Sir Kay hands back what you left behind.');
        expect(packAfterReclaim.sort()).toEqual([...CARRIED].sort());
        expect(heldAfterReclaim).toBe(0);
    });
});

/**
 * The False Knight: a White Knight who offers to spar, until half his hitpoints are gone and he drops the disguise,
 * a Black Knight from then on, slamming the ground around him.
 */
describe('a boss that changes form', () => {
    // NPCs by key: their numbers are the registry's, never the test's (the NPC id shuffle test).
    const WHITE_KNIGHT = () => findNpc('rs:white_knight').gameId;
    const BLACK_KNIGHT = () => findNpc('rs:black_knight').gameId;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let outcome: BossOutcome | undefined;
    const forms = new Set<number>();
    const shouts: string[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 72 });
        scene.placePlayer({ at: { x: 2758, y: 3494 }, skills: { attack: 60, strength: 60, defence: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        const owner = scene.world.findPlayer(scene.username)!;

        const starting = startBossFight(owner, 'boss:false_knight');
        for (let tick = 0; tick < 12; tick++) {
            shouts.push(...shoutsOf((await time.advance(1)).observations));
        }
        const fight = await starting;
        fight.outcome.then(result => (outcome = result));
        for (let tick = 0; tick < 500 && outcome === undefined; tick++) {
            shouts.push(...shoutsOf((await time.advance(1)).observations));
            if (tick % 2 === 0) {
                const knight = (await player.look(10)).entities.find(
                    entity => entity.type === 'npc' && entity.index === fight.boss.worldIndex,
                );
                if (knight?.id !== undefined && knight.id !== null) {
                    forms.add(knight.id);
                }
            }
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts as a White Knight and ends as a Black Knight', () => {
        expect(forms).toContain(WHITE_KNIGHT());
        expect(forms).toContain(BLACK_KNIGHT());
    });

    it('says so', () => {
        expect(shouts).toEqual(expect.arrayContaining(['Well met, friend. Shall we spar?', 'Enough of this disguise!']));
    });

    it('is won', () => {
        expect(outcome).toBe('won');
    });
});
