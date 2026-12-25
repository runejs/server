import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Abyss lies north of the Wilderness on the map, and is no part of it: a teleport spell takes a player out, and two
 * players there may not fight.
 */
const SPELLBOOK = 192;
const VARROCK_TELEPORT = 12;
const RUNES = [
    { itemId: 563, amount: 5 }, // law
    { itemId: 556, amount: 15 }, // air
    { itemId: 554, amount: 5 }, // fire
];
const ABYSS = { x: 3039, y: 4835 };

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe('the Abyss', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 142 });
        scene.placePlayer({ at: ABYSS, skills: { magic: 25 }, inventory: RUNES });
        scene.placeSecondPlayer({ at: { x: ABYSS.x + 1, y: ABYSS.y } });
        scene.removeNpcsInView(ABYSS);
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has no Wilderness level, and refuses one player the other', async () => {
        const me = scene.world.findPlayer(scene.username)!;
        const other = scene.world.findPlayer(scene.secondUsername)!;
        expect(scene.truth().player.combat.wildernessLevel).toBe(0);
        // The menu has no Attack here, so no client can ask for it: the request is made by hand
        const { entities } = await player.look(5);
        const shown = entities.find(({ type, name }) => type === 'player' && name?.toLowerCase() === scene.secondUsername)!;
        expect((await player.menuFor(shown.ref)).options).not.toContain('Attack');
        me.actionPipeline.call('player_interaction', me, other, new Position(other.position.x, other.position.y, 0), 'attack');
        const seen = (await time.advance(3)).observations;
        expect(messages(seen)).toContain("You can't attack players who aren't in the Wilderness.");
        expect(scene.truth().player.combat.target).toBeNull();
    });

    it('is left by a teleport spell', async () => {
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | VARROCK_TELEPORT}`);
        const seen = (await time.advance(6)).observations;
        expect(messages(seen)).not.toContain('A mysterious force blocks your teleport spell!');
        const { x, y } = scene.truth().player.position;
        expect([Math.abs(x - 3212) < 5, Math.abs(y - 3424) < 5]).toEqual([true, true]);
        expect(scene.world.findPlayer(scene.username)!.inventory.amount(563)).toBe(4);
    });
});
