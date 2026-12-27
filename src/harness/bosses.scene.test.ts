import { findNpc } from '@engine/config/config-handler';
import type { BossFight, BossOutcome } from '@plugins/bosses/boss-fight';
import { startBossFight } from '@plugins/bosses/boss-fight';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Sir Mordred, a boss written as data (data/config/bosses/keep-le-faye.json), fought in an arena of the player's own:
 * he calls out at each phase, puts the lights out (a lit black candle keeps one level of the dark away), drops
 * rocks on tiles marked with dust a moment before, and calls two knights in. Beaten, he gives his last line, and
 * the player is back where they started with the lights on. A second player beside them sees none of it.
 */
describe('a boss fight', () => {
    const FIRST = { x: 2758, y: 3494 };
    const SECOND = { x: 2760, y: 3494 };
    // NPCs by key: their numbers are the registry's, never the test's (the NPC id shuffle test).
    const MORDRED = () => findNpc('rs:sir_mordred').gameId;
    const RENEGADE_KNIGHT = () => findNpc('rs:renegade_knight').gameId;
    const LIT_BLACK_CANDLE = 32;
    const DUST = 86;
    const ROCKFALL = 60;
    // Darkness 3 lessened by the candle to 2: the fade's second step
    const DARKNESS_WITH_CANDLE = 98;
    const FIGHTER = { attack: 50, strength: 50, defence: 99, hitpoints: 99 };

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let fight: BossFight;
    let outcome: BossOutcome | undefined;
    const shouts: string[] = [];
    const graphics = new Set<number>();
    // The overlay at each look while the lights-out phase (the second) was playing
    const darkPhaseOverlays = new Set<number | null>();
    const npcsSeen = new Set<number>();
    const npcsSeenBySecond = new Set<number>();
    let startedAt: { x: number; y: number };
    let endedAt: { x: number; y: number };
    let overlayAtEnd: number | null;

    const record = (observations: Observation[]) => {
        for (const observation of observations) {
            if (observation.type === 'npc.chat') {
                shouts.push(String((observation as { text?: unknown }).text));
            }
            if (/Stationary/i.test(observation.type)) {
                graphics.add(Number((observation as { id?: unknown }).id));
            }
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: FIRST, skills: FIGHTER, inventory: [LIT_BLACK_CANDLE] });
        scene.placeSecondPlayer({ at: SECOND });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
        const owner = scene.world.findPlayer(scene.username)!;
        startedAt = { x: owner.position.x, y: owner.position.y };

        const starting = startBossFight(owner, 'boss:sir_mordred');
        for (let tick = 0; tick < 12; tick++) {
            const [toPlayer] = await time.advanceAll(1);
            record(toPlayer);
        }
        fight = await starting;
        fight.outcome.then(result => (outcome = result));

        for (let tick = 0; tick < 600 && outcome === undefined; tick++) {
            // Kept alive to see all of it: how hard he is, boss-ordinary measures
            if (owner.skills.hitpoints.level > 0) {
                setHitpoints(owner, FIGHTER.hitpoints);
            }
            const [toPlayer] = await time.advanceAll(1);
            record(toPlayer);
            if (tick % 3 === 0) {
                const look = await player.look(10);
                if (fight.phase === 1) {
                    darkPhaseOverlays.add(look.interfaces.walkable);
                }
                look.entities.filter(entity => entity.type === 'npc').forEach(entity => npcsSeen.add(entity.id!));
                (await second.look(10)).entities
                    .filter(entity => entity.type === 'npc')
                    .forEach(entity => npcsSeenBySecond.add(entity.id!));
            }
        }
        await time.advanceAll(2);
        endedAt = { x: owner.position.x, y: owner.position.y };
        overlayAtEnd = (await player.look(0)).interfaces.walkable;
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is won', () => {
        expect(outcome).toBe('won');
    });

    it('has the boss call out at every phase, and at the end', () => {
        expect(shouts).toEqual(
            expect.arrayContaining([
                "You'll not leave this keep alive!",
                'Mother! Put out the lights!',
                'To me, my knights!',
                'Mother... forgive me...',
            ]),
        );
    });

    it('makes some of his turns specials, with their own lines', () => {
        const specials = ["Feel the edge of Camelot's blade!", 'Kneel!', 'Mother, strike them down!'];
        expect(specials.filter(line => shouts.includes(line)).length).toBeGreaterThanOrEqual(2);
    });

    it('darkens the view, a level less for the lit candle', () => {
        expect([...darkPhaseOverlays]).toEqual([DARKNESS_WITH_CANDLE]);
    });

    it('marks the tiles with dust before the rocks fall', () => {
        expect(graphics).toContain(DUST);
        expect(graphics).toContain(ROCKFALL);
    });

    it('brings in the knights', () => {
        expect(npcsSeen).toContain(MORDRED());
        expect(npcsSeen).toContain(RENEGADE_KNIGHT());
    });

    it('happens out of sight of the player beside them', () => {
        expect(npcsSeenBySecond).not.toContain(MORDRED());
        expect(npcsSeenBySecond).not.toContain(RENEGADE_KNIGHT());
    });

    it('brings the player back where they started, with the lights on', () => {
        expect(endedAt).toEqual(startedAt);
        expect(overlayAtEnd).toBeNull();
    });
});
