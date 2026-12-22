import { gameId } from '@engine/config/item-keys';
import { forbiddenOnEntrana } from '../plugins/travel/entrana-search';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The Monk of Entrana's ship and Hajedy's cart, as Lost City 377's scripts run them: the monk at Port Sarim turns
 * back a player carrying a weapon, and takes one without over to Entrana; the monk there takes them back; Hajedy,
 * with Shilo Village not yet done, tells of the troubles, and so does his cart's Board.
 */
const MONK = 657;
const MONK_ON_ENTRANA = 658;
const HAJEDY = 510;

const talkTo = async (player: PlayerChannel, npcId: number): Promise<void> => {
    const npc = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.id === npcId);
    if (!npc) {
        throw new Error(`no npc ${npcId} in view`);
    }
    await player.click(npc.ref, 'Talk-to');
};

describe('the ship to Entrana', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y},${self().position.level}`;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 37 });
        await scene.spawnNpc('rs:monk_of_entrana', { x: 3045, y: 3236 });
        await scene.spawnNpc('rs:monk_of_entrana:658', { x: 2834, y: 3335 });
        scene.placePlayer({ at: { x: 3046, y: 3235 }, inventory: [{ itemId: gameId('rs:bronze_sword'), amount: 1 }] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const refused = (key: string) => forbiddenOnEntrana(gameId(key));

    it('refuses weapons, armour and cannon parts', () => {
        const forbidden = [
            'rs:bronze_sword',
            'rs:abyssal_whip',
            'rs:rune_halberd',
            'rs:bronze_dart',
            'rs:rune_javelin',
            'rs:oak_blackjack',
            'rs:saradomin_banner',
            'rs:leather_body',
            'rs:mystic_hat',
            'rs:ahrims_hood',
            'rs:rune_boots',
            'rs:gloves:7462',
            'rs:cannon_base',
            // 2009scape alone lets these two through; the operator ruled that they are refused
            'rs:wizard_boots',
            'rs:flowers',
            'rs:flowers:2476',
        ];
        expect(forbidden.filter(key => !refused(key))).toEqual([]);
    });

    it('lets robes, plain clothing, jewellery, ammunition and the named exceptions through', () => {
        const allowed = [
            'rs:monk_s_robe',
            'rs:monk_s_robe:544',
            'rs:priest_gown',
            'rs:zamorak_robe:1035',
            'rs:red_partyhat',
            'rs:holy_book',
            'rs:damaged_book',
            'rs:leather_gloves',
            'rs:cape:1019',
            'rs:team_50_cape',
            'rs:gloves',
            'rs:gloves:2912',
            'rs:amulet_of_glory',
            'rs:bronze_arrow',
            'rs:coins',
        ];
        expect(allowed.filter(refused)).toEqual([]);
    });

    it('turns back a player carrying a weapon, after the search', async () => {
        await talkTo(player, MONK);
        const said = await new Conversation(player, time).through(["Yes, okay, I'm ready to go."]);
        expect(said.join(' ')).toContain('The monk quickly searches you.');
        expect(said.join(' ')).toContain('NO WEAPONS OR ARMOUR are permitted on holy Entrana AT ALL.');
        expect(self().position.level).toBe(0);
    });

    it('takes a player in robes over to Entrana, where they walk ashore', async () => {
        self().inventory.clear();
        self().inventory.add(gameId('rs:monk_s_robe'));
        await talkTo(player, MONK);
        const chat = new Conversation(player, time);
        await chat.through(["Yes, okay, I'm ready to go."]);
        for (let tick = 0; tick < 20 && at() !== '2834,3331,1'; tick++) {
            await time.advance(1);
        }
        expect(at()).toBe('2834,3331,1');
        await chat.until('The ship arrives at Entrana.');
        await time.advance(1);
        await chat.click('Click here to continue');
        const plank = (await player.look(4)).entities.find(e => e.type === 'object' && e.id === 2415)!;
        await player.click(plank.ref, 'Cross');
        await time.advance(6);
        expect(self().position.level).toBe(0);
    });

    it("sails back to Port Sarim with Entrana's monk", async () => {
        await talkTo(player, MONK_ON_ENTRANA);
        const chat = new Conversation(player, time);
        await chat.through(["Yes, I'm ready to go."]);
        for (let tick = 0; tick < 20 && at() !== '3048,3231,1'; tick++) {
            await time.advance(1);
        }
        expect(at()).toBe('3048,3231,1');
        await chat.until('The ship arrives at Port Sarim.');
    });
});

describe("Hajedy's cart", () => {
    let scene: Scene;

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells of the troubles while Shilo Village is not done, on Talk-to and on the cart', async () => {
        scene = await Scene.create({ seed: 38 });
        await scene.spawnNpc('rs:hajedy', { x: 2779, y: 3211 });
        scene.placePlayer({ at: { x: 2780, y: 3212 } });
        const { player, time } = await scene.begin();
        await time.advance(2);
        await talkTo(player, HAJEDY);
        const said = await new Conversation(player, time).through([]);
        expect(said.join(' ')).toContain('We used to run cart trips down to Shilo Village');
        const cart = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === 2230);
        expect(cart).toBeDefined();
        await player.click(cart!.ref, 'Board');
        const boarded = await new Conversation(player, time).through([]);
        expect(boarded.join(' ')).toContain('A nearby man walks over to you.');
        expect(boarded.join(' ')).toContain('We used to run cart trips down to Shilo Village');
    }, 180_000);
});
