import { findItem } from '@engine/config/config-handler';
import { underAttackBy } from '@plugins/combat/core/combat-state';
import { ArenaStage, CASTS_TO_LEARN, arenaStageOf, godSpellLearned, mageArenaOf } from '@plugins/world/mage-arena/state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Training in the Mage Arena, from 2004scape's god spell scripts and `battle_mage.rs2`: a player who has not beaten
 * Kolodion is not fought by the battle mages, nor may fight them; one who has is set upon, the mage calling on its
 * god; each god spell cast in the arena counts, and the last cast frees it for use anywhere, in the game's words.
 * `::magearena` sets a player's way through the arena.
 */
const id = (key: string): number => findItem(key)!.gameId;
const SPELLBOOK = 192;
const SARADOMIN_STRIKE = 38;
const FIRE_BLAST = 29;
const IN_THE_ARENA = { x: 3110, y: 3920 };
const MAGE_TILE = { x: 3113, y: 3920 };
const RUNES = [
    { itemId: 554, amount: 500 }, // fire
    { itemId: 556, amount: 500 }, // air
    { itemId: 565, amount: 500 }, // blood
    { itemId: 560, amount: 500 }, // death
];

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));
const overhead = (observations: Observation[]): string[] =>
    observations.filter(observation => observation.type === 'npc.chat').map(observation => String(observation.text));

const castAt = async (player: PlayerChannel, time: Lockstep, button: number, name: string): Promise<Observation[]> => {
    const mage = (await player.look(6)).entities.find(
        entity => entity.type === 'npc' && entity.name === name && entity.at.x === MAGE_TILE.x,
    )!;
    await player.openTab(6);
    await time.advance(1);
    await player.click(`widget:${(SPELLBOOK << 16) | button}`);
    await player.click(mage.ref, 'Cast');
    return (await time.advance(6)).observations;
};

describe('the battle mages, before Kolodion is beaten', () => {
    let scene: Scene;
    let seen: Observation[] = [];
    let refused: string[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 111 });
        scene.placePlayer({ at: IN_THE_ARENA, skills: { magic: 99, hitpoints: 99 }, inventory: RUNES });
        await scene.spawnNpc('rs:battle_mage_zamorak', MAGE_TILE, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.savedMetadata.mageArena = { stage: ArenaStage.Ogre, casts: {} };
        seen = (await time.advance(12)).observations;
        refused = messages(await castAt(player, time, FIRE_BLAST, 'Battle mage'));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves the player alone', () => {
        expect(seen.some(observation => observation.type === 'self.hit')).toBe(false);
        expect(overhead(seen)).not.toContain('Feel the wrath of Zamorak.');
    });

    it('will not be fought', () => {
        expect(refused).toContain('You are not ready to fight the battle mages.');
    });
});

/** Jagex's manual, article 1982, 2 November 2006: "will not attack you if you do not attack them". */
describe('a battle mage by a follower of his own god, in the cape and with the staff', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 117 });
        scene.placePlayer({
            at: IN_THE_ARENA,
            skills: { magic: 99, hitpoints: 99 },
            equipment: { main_hand: id('rs:zamorak_staff'), back: id('rs:zamorak_cape') },
            inventory: RUNES,
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:battle_mage_zamorak', MAGE_TILE, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        self().savedMetadata.mageArena = { stage: ArenaStage.StaffGiven, casts: {} };
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('hails their god now and then, and never attacks: they are in no fight', async () => {
        const seen = (await time.advance(80)).observations;
        expect(new Set(overhead(seen))).toEqual(new Set(['Hail Zamorak!']));
        expect(seen.filter(({ type }) => type === 'self.hit' || type === 'npc.animation')).toEqual([]);
        expect(underAttackBy(self())).toEqual([]);
    });

    it('fights back once struck', async () => {
        await castAt(player, time, FIRE_BLAST, 'Battle mage');
        const seen = (await time.advance(12)).observations;
        expect(overhead(seen)).not.toContain('Hail Zamorak!');
        expect(underAttackBy(self())).toHaveLength(1);
    });
});

describe('training with a god spell', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const seen: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 113 });
        scene.placePlayer({
            at: IN_THE_ARENA,
            rights: 'admin',
            skills: { magic: 99, hitpoints: 99, defence: 99 },
            equipment: { main_hand: id('rs:saradomin_staff'), back: id('rs:saradomin_cape') },
            inventory: RUNES,
        });
        await scene.spawnNpc('rs:battle_mage_zamorak', MAGE_TILE, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        // Kolodion beaten, the staff given, two casts short of learning Saradomin Strike
        self().savedMetadata.mageArena = { stage: ArenaStage.StaffGiven, casts: { 'rs:saradomin_strike': CASTS_TO_LEARN - 2 } };
        seen.push(...(await time.advance(12)).observations);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is set upon by a battle mage, calling on its god', () => {
        expect(overhead(seen)).toContain('Feel the wrath of Zamorak.');
        expect(seen.some(observation => observation.type === 'self.graphic' && [78, 85].includes(Number(observation.id)))).toBe(true);
    });

    it('counts each cast in the arena, and the last frees the spell', async () => {
        seen.push(...(await castAt(player, time, SARADOMIN_STRIKE, 'Battle mage')));
        expect(mageArenaOf(self()).casts['rs:saradomin_strike']).toBe(CASTS_TO_LEARN - 1);
        expect(godSpellLearned(self(), 'rs:saradomin_strike')).toBe(false);
        seen.push(...(await castAt(player, time, SARADOMIN_STRIKE, 'Battle mage')));
        expect(messages(seen)).toContain('You can now cast Saradomin Strike outside the Arena.');
        expect(godSpellLearned(self(), 'rs:saradomin_strike')).toBe(true);
    });

    it('sets the way through the arena by ::magearena', async () => {
        await player.say('::magearena 0');
        await time.advance(2);
        expect(arenaStageOf(self())).toBe(ArenaStage.NotStarted);
        await player.say('::magearena 8 99');
        await time.advance(2);
        expect(arenaStageOf(self())).toBe(ArenaStage.StaffGiven);
        expect(godSpellLearned(self(), 'rs:flames_of_zamorak')).toBe(true);
    });
});
