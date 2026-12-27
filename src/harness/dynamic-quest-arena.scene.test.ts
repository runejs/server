import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// The plugin reads its quests when the world loads it, so the fixture root has to be set before the scene boots.
process.env.RUNEJS_DYNAMIC_QUESTS = join(__dirname, 'fixtures', 'dynamic-quests-arena');
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * A quest fight in an arena, the default: the player fades into a private copy of the place and fights a copy of
 * the cast member there (Romeo as a black knight), while a second player beside them sees Romeo standing as he
 * was, and neither the knight nor the first player. Beaten, the copy yields, the player fades back, and the defeat
 * beat is spoken by the shared Romeo, who never changed.
 */
describe.each([
    ['by a blow', false],
    ["by the player's ring of recoil, which is nobody's blow", true],
])('a quest fight in an arena, won %s', (_, byRecoil) => {
    const QUEST = 'dq:harness_arena';

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let romeoIndex: number;

    const self = () => scene.world.findPlayer(scene.username)!;
    const romeo = () => scene.world.npcList[romeoIndex];
    const npcsSeenBy = async (channel: PlayerChannel) =>
        (await channel.look(10)).entities.filter(entity => entity.type === 'npc').map(entity => ({ ref: entity.ref, name: entity.name }));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 17 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        scene.placeSecondPlayer({ at: { x: 3222, y: 3216 } });
        const spawned = await scene.spawnNpc('rs:romeo', { x: 3223, y: 3218 });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
        chat = new Conversation(player, time);
        romeoIndex = spawned.worldIndex;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('fades the player into a private arena with a black knight in Romeo’s place', async () => {
        await player.click(`npc:${romeoIndex}`, 'Talk-to');
        await chat.through(['Have at you!']);
        await time.advance(12);

        expect(self().arena?.open).toBe(true);
        const seen = await npcsSeenBy(player);
        expect(seen.map(npc => npc.name)).toContain('Black Knight');
        expect(seen.map(npc => npc.name)).not.toContain('Romeo');
    });

    it('leaves the shared world as it was: the second player sees Romeo, and not the fight', async () => {
        expect(romeo().key).toBe('rs:romeo');
        const seen = await npcsSeenBy(second);
        expect(seen.map(npc => npc.name)).toContain('Romeo');
        expect(seen.map(npc => npc.name)).not.toContain('Black Knight');
        const players = (await second.look(10)).entities.filter(entity => entity.type === 'player');
        expect(players).toEqual([]);
    });

    it('beaten, the knight yields: the player fades back and Romeo speaks the defeat beat', async () => {
        const knight = (await npcsSeenBy(player)).find(npc => npc.name === 'Black Knight')!;
        await player.click(knight.ref, 'Attack');
        if (byRecoil) {
            // Shut in till it is over, the player would never get out of a fight that ends without them
            const foe = scene.world.npcList[Number(knight.ref.split(':')[1])]!;
            for (let tick = 0; tick < 60 && combatStateOf(foe).damageLog.size === 0; tick++) {
                await time.advance(1);
            }
            setHitpoints(foe, 1);
            dealDamage(foe, { damage: 1, recoil: true });
        }
        await chat.until('Enough! I yield.', 300);

        expect(self().arena).toBeFalsy();
        expect(romeo().key).toBe('rs:romeo');
        await chat.through([]);
        expect(self().getQuest(QUEST).progress).toBe('complete');
    });
});
