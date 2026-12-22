import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** A crowd about the player, small enough for each to be in the mouse's reach. */
const crowd = (seed: number, cooking: number, spawns: Record<string, string>) => {
    const TILES = [
        [3219, 3220],
        [3225, 3220],
        [3219, 3216],
        [3225, 3216],
        [3220, 3222],
        [3224, 3222],
        [3220, 3214],
    ];
    const npcs: Record<string, Npc> = {};
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed });
        for (const [k, [name, key]] of Object.entries(spawns).entries()) {
            const [x, y] = TILES[k];
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99, cooking } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const self = () => scene.world.findPlayer(scene.username)!;
    const click = async (npc: Npc, option: string): Promise<void> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };
    return {
        npcs,
        self,
        relog: () => scene.relog(time),
        talkTo: async (npc: Npc, choices: string[] = []): Promise<string> => {
            await click(npc, 'Talk-to');
            const said = await talkThrough(player, time, choices);
            await time.advance(2);
            return said;
        },
        /** The heading of the shop that opens. */
        shopAfter: async (npc: Npc, option: string, choices: string[] = []): Promise<string> => {
            await click(npc, option);
            if (choices.length > 0) {
                await talkThrough(player, time, choices);
            }
            const SHOP = 300;
            for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== SHOP; tick++) {
                await time.advance(1);
            }
            return ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').join(' ');
        },
    };
};

/** The gang by the Dwarven Mine, Falador's gardeners, and others with a few words each. */
describe('people with a few words', () => {
    const { npcs, talkTo } = crowd(121, 1, {
        cuffs: 'rs:cuffs',
        narf: 'rs:narf',
        rusty: 'rs:rusty',
        jeff: 'rs:jeff',
        gardener: 'rs:gardener:3234',
        guard: 'rs:guard:2704',
        rolad: 'rs:rolad',
    });

    it('has the gang say they are no robbers', async () => {
        expect(await talkTo(npcs.cuffs)).toContain('Just a band of innocent walkers');
        expect(await talkTo(npcs.narf)).toContain('Where did you get a name like that?');
        expect(await talkTo(npcs.rusty)).toContain('Oh, what a shame.');
        expect(await talkTo(npcs.jeff)).toContain('Oh, forget it.');
    });

    it('has the gardener, the guard on the roof and the dwarf say theirs', async () => {
        expect(await talkTo(npcs.gardener)).toContain('Right...');
        expect(await talkTo(npcs.guard, ["No-one, there's no-one here."])).toContain('Maybe you should leave him alone now.');
        expect(await talkTo(npcs.rolad)).toContain('No, never heard of you.');
    });
});

/** Romily Weaklax and his pies, Olivia's seeds, Usi, and Bellemorde. */
describe('people with something to sell, and a cat', () => {
    // At level 10 there is one pie he can ask for
    const { npcs, self, relog, talkTo, shopAfter } = crowd(122, 10, {
        romily: 'rs:romily_weaklax',
        olivia: 'rs:olivia',
        usi: 'rs:usi',
        cat: 'rs:bellemorde',
    });
    const REDBERRY = 'rs:redberry_pie:0';
    const held = (key: string) => self().inventory.amount(gameId(key));
    const bring = (amount: number): void => {
        for (let k = 0; k < amount; k++) {
            self().giveItem(gameId(REDBERRY));
        }
    };
    const errand = () => self().savedMetadata.pieErrand as { pie: string; left: number } | undefined;

    it('opens the pie shop and the seed stall, by Trade and by talk', async () => {
        expect(await shopAfter(npcs.romily, 'Trade')).toContain('Pie Shop');
        expect(await shopAfter(npcs.romily, 'Talk-to', ["I'd like to buy some pies."])).toContain('Pie Shop');
        expect(await shopAfter(npcs.olivia, 'Talk-to', ['Yes'])).toContain('Draynor Seed Market.');
        expect(await talkTo(npcs.olivia, ['Where do I get rarer seeds from?'])).toContain('The Master Farmers');
    });

    it('sends a player to bake 4 to 28 pies, and pays 15 coins for each redberry pie', async () => {
        const said = await talkTo(npcs.romily, ['Do you need any help?', 'Sure, what do you need?']);
        const { left } = errand()!;
        expect(left).toBeGreaterThanOrEqual(4);
        expect(left).toBeLessThanOrEqual(28);
        expect(said).toContain(`can you bake me ${left} Redberry Pies please.`);

        const deliver = ["I've got those pies you wanted."];
        expect(await talkTo(npcs.romily, deliver)).toContain(`any of the ${left} Redberry Pies I requested.`);
        bring(3);
        expect(await talkTo(npcs.romily, deliver)).toContain(`the other ${left - 3} that'd be great!`);
        expect([held(REDBERRY), held('rs:coins')]).toEqual([0, 45]);

        await relog();
        expect(errand()).toEqual({ pie: 'Redberry', left: left - 3 });
        // One more than he asked for, which he leaves the player
        bring(left - 2);
        expect(await talkTo(npcs.romily, deliver)).toContain('Thank you very much!');
        expect([held(REDBERRY), held('rs:coins')]).toEqual([1, left * 15]);
        expect(await talkTo(npcs.romily, ["I'm good thanks."])).toContain('Do you need any help?');
    });

    it('has Usi find it warm, and the cat hiss at one who cannot speak to cats', async () => {
        expect(await talkTo(npcs.usi)).toContain("it's a bit warm.");
        expect(await talkTo(npcs.cat)).toContain('Hiss!');
        self().equipment.set(2, { itemId: gameId('rs:catspeak_amulet'), amount: 1 });
        expect(await talkTo(npcs.cat)).toContain('I hunt and eat what I need by myself.');
    });
});
