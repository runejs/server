import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { type Heard, listen } from './util/listen';

/**
 * The guilds' doors, as 2004Scape's scripts have them: each keeper turns away a player short of the guild's
 * requirement, and a player who meets it walks through, the door swinging open for two ticks behind them. Each
 * answers the tick after the player's last step, as live OSRS's walk-through guild doors do (+1, rune-js-research's
 * ARRIVE-TIMING.md); the Mining Guild's ladder holds a player who may go down a second tick (p_arrivedelay).
 */
describe('the guild doors', () => {
    type Tile = { x: number; y: number };
    const INVISIBLE_WALL = 83;
    const BIG_DOOR_OPEN = 46;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let heard: Heard[];

    const self = () => scene.world.findPlayer(scene.username)!;
    const isTile = (look: Look, tile: Tile): boolean => look.self.position.x === tile.x && look.self.position.y === tile.y;
    const objectAt = (look: Look, id: number, at: Tile): boolean =>
        look.entities.some(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
    const talking = (look: Look): boolean => look.interfaces.chatbox !== null || look.interfaces.dialogue !== null;

    const standAt = async (at: Tile, level = 0): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().teleport(new Position(at.x, at.y, level));
        await time.advance(3);
    };

    interface Used {
        /** Ticks the client showed the player on the tile they walked up to before the answer; -1 if none came. */
        shownBeside: number;
        look: Look;
        text: string;
        /** The sounds played since the click. */
        heard: number[];
    }

    const sounds = (): number[] => heard.filter(each => !each.jingle).map(each => each.id);

    /**
     * Clicks the object and waits for `answer`, counting the ticks the player was shown on the tile they walked up to
     * (the last tile before the answer moved them, or the tile they stand on when it did not).
     */
    const use = async (id: number, at: Tile, option: string, answer: (look: Look) => boolean): Promise<Used> => {
        const target = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!target) {
            throw new Error(`No object ${id} at ${at.x},${at.y} in view.`);
        }
        heard.splice(0);
        await player.click(target.ref, option);
        const positions: string[] = [];
        for (let tick = 0; tick < 20; tick++) {
            await time.advance(1);
            const look = await player.look(12);
            const here = `${look.self.position.x},${look.self.position.y}`;
            if (answer(look)) {
                const walkedUpTo = positions.length && positions[positions.length - 1] !== here ? positions[positions.length - 1] : here;
                const text = talking(look) ? (await chat.text()).join(' ') : '';
                return { shownBeside: positions.filter(position => position === walkedUpTo).length, look, text, heard: sounds() };
            }
            positions.push(here);
        }
        return { shownBeside: -1, look: await player.look(12), text: '', heard: sounds() };
    };

    const wear = (key: string, slot: 'torso' | 'head'): void => {
        self().equipment.set(equipmentIndex(slot), { itemId: gameId(key), amount: 1 });
    };

    // The Crafting Guild, south of its door
    const CRAFTING_DOOR = { x: 2933, y: 3289 };
    const CRAFTING_INSIDE = { x: 2933, y: 3288 };
    let craftingShort: Used;
    let craftingNoApron: Used;
    let craftingIn: Used;
    let craftingSwung: Look;
    /** What the server has on the door's tile and the next one while the door stands swung. */
    let craftingSwungOnServer: { door: number[]; wall: number[]; leaf: number[][] };
    let craftingShut: Look;
    let craftingOut: Used;

    // The Cooks' Guild, north of its door
    const COOKS_DOOR = { x: 3143, y: 3444 };
    let cooksShort: Used;
    let cooksNoHat: Used;
    let cooksIn: Used;

    // The Fishing Guild, north of its door
    const FISHING_DOOR = { x: 2611, y: 3394 };
    let fishingShort: Used;
    let fishingIn: Used;

    const CHAMPIONS_DOOR = { x: 3191, y: 3363 };
    const CHAMPIONS_INSIDE = { x: 3191, y: 3362 };
    const BEFORE_THE_CHAMPIONS = { x: 3191, y: 3366 };
    let championsIn: Used;
    let championsOut: Used;
    let championsShort: Used;

    // The Mining Guild, under Falador: its door, and the ladder down to it
    const MINING_DOOR = { x: 3046, y: 9756 };
    const MINING_LADDER = { x: 3018, y: 3339 };
    let miningShort: Used;
    let miningThrough: Used;
    let ladderShort: Used;
    let ladderDown: Used;
    let ladderFrom: Tile;

    // The Ranging Guild, south-east of its diagonal door
    const RANGING_DOOR = { x: 2658, y: 3438 };
    const RANGING_INSIDE = { x: 2659, y: 3437 };
    let rangingShort: Used;
    let rangingIn: Used;

    // The Magic Guild's west doors, the guild east of them
    const MAGIC_RIGHT = { x: 2584, y: 3087 };
    const MAGIC_INSIDE = { x: 2585, y: 3087 };
    let magicShort: Used;
    let magicIn: Used;
    let magicSwungOnServer: number[][];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 44 });
        scene.placePlayer({ at: { x: 2933, y: 3292 } });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        heard = listen(time);
        await time.advance(2);
        const skills = self().skills;
        skills.setLevel('crafting', 1);

        craftingShort = await use(2647, CRAFTING_DOOR, 'Open', talking);
        await standAt({ x: 2933, y: 3292 });
        skills.setLevel('crafting', 40);
        craftingNoApron = await use(2647, CRAFTING_DOOR, 'Open', talking);
        await standAt({ x: 2933, y: 3292 });
        wear('rs:brown_apron', 'torso');
        craftingIn = await use(2647, CRAFTING_DOOR, 'Open', look => isTile(look, CRAFTING_INSIDE));
        craftingSwung = craftingIn.look;
        const instance = self().instance;
        const doorTile = instance.getTileModifications(new Position(CRAFTING_DOOR.x, CRAFTING_DOOR.y, 0)).mods;
        const leafTile = instance.getTileModifications(new Position(CRAFTING_INSIDE.x, CRAFTING_INSIDE.y, 0)).mods;
        craftingSwungOnServer = {
            door: doorTile.hiddenObjects.map(o => o.objectId),
            wall: doorTile.spawnedObjects.map(o => o.objectId),
            leaf: leafTile.spawnedObjects.map(o => [o.objectId, o.orientation]),
        };
        await time.advance(3);
        craftingShut = await player.look(12);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        craftingOut = await use(2647, CRAFTING_DOOR, 'Open', look => isTile(look, CRAFTING_DOOR));

        await standAt({ x: 3143, y: 3440 });
        skills.setLevel('cooking', 1);
        cooksShort = await use(2712, COOKS_DOOR, 'Open', talking);
        await standAt({ x: 3143, y: 3440 });
        skills.setLevel('cooking', 32);
        cooksNoHat = await use(2712, COOKS_DOOR, 'Open', talking);
        await standAt({ x: 3143, y: 3440 });
        wear('rs:chef_s_hat', 'head');
        cooksIn = await use(2712, COOKS_DOOR, 'Open', look => isTile(look, COOKS_DOOR));

        await standAt({ x: 2611, y: 3390 });
        skills.setLevel('fishing', 1);
        fishingShort = await use(2025, FISHING_DOOR, 'Open', look => talking(look) || isTile(look, FISHING_DOOR));
        skills.setLevel('fishing', 68);
        fishingIn = await use(2025, FISHING_DOOR, 'Open', look => isTile(look, FISHING_DOOR));

        await standAt(BEFORE_THE_CHAMPIONS);
        championsShort = await use(1805, CHAMPIONS_DOOR, 'Open', talking);
        await standAt(BEFORE_THE_CHAMPIONS);
        const points = jest.spyOn(self(), 'getQuestPoints').mockReturnValue(32);
        championsIn = await use(1805, CHAMPIONS_DOOR, 'Open', look => talking(look) && isTile(look, CHAMPIONS_INSIDE));
        self().interfaceState.closeAllSlots();
        await time.advance(4);
        championsOut = await use(1805, CHAMPIONS_DOOR, 'Open', look => isTile(look, CHAMPIONS_DOOR));
        points.mockRestore();

        await standAt({ x: 3046, y: 9759 });
        skills.setLevel('mining', 1);
        miningShort = await use(2112, MINING_DOOR, 'Open', talking);
        await standAt({ x: 3046, y: 9759 });
        skills.setLevel('mining', 60);
        miningThrough = await use(2112, MINING_DOOR, 'Open', look => look.self.position.y < 9757 && look.self.position.y >= 9755);

        await standAt({ x: 3014, y: 3339 });
        skills.setLevel('mining', 1);
        ladderShort = await use(2113, MINING_LADDER, 'Climb-down', talking);
        await standAt({ x: 3014, y: 3339 });
        skills.setLevel('mining', 60);
        let from = { x: 0, y: 0 };
        ladderDown = await use(2113, MINING_LADDER, 'Climb-down', look => {
            if (look.self.position.y < 6400) {
                from = { x: look.self.position.x, y: look.self.position.y };
            }
            return look.self.position.y > 6400;
        });
        ladderFrom = from;

        await standAt({ x: 2655, y: 3438 });
        skills.setLevel('ranged', 1);
        rangingShort = await use(2514, RANGING_DOOR, 'Open', look => talking(look) || isTile(look, RANGING_INSIDE));
        await standAt({ x: 2655, y: 3438 });
        skills.setLevel('ranged', 40);
        rangingIn = await use(2514, RANGING_DOOR, 'Open', look => isTile(look, RANGING_INSIDE));

        await standAt({ x: 2582, y: 3087 });
        skills.setLevel('magic', 1);
        magicShort = await use(1601, MAGIC_RIGHT, 'Open', look => talking(look) || isTile(look, MAGIC_INSIDE));
        await standAt({ x: 2582, y: 3087 });
        skills.setLevel('magic', 66);
        magicIn = await use(1601, MAGIC_RIGHT, 'Open', look => isTile(look, MAGIC_INSIDE));
        const leaves = (x: number, y: number) =>
            self()
                .instance.getTileModifications(new Position(x, y, 0))
                .mods.spawnedObjects.map(o => [o.objectId, o.x, o.y, o.orientation]);
        magicSwungOnServer = [...leaves(2585, 3087), ...leaves(2585, 3088)];
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    describe('the Crafting Guild', () => {
        it('turns away a player under level 40 the tick after they walk up', () => {
            expect(craftingShort.shownBeside).toBe(1);
            expect(craftingShort.text).toContain('You must be level 40 or above to enter.');
        });

        it('turns away a player without a brown apron, who says they have none', async () => {
            expect(craftingNoApron.text).toContain("Where's your brown apron?");
        });

        it('lets a crafter in an apron through the tick after they walk up, and welcomes them', () => {
            expect(craftingIn.shownBeside).toBe(1);
            expect(craftingIn.text).toContain('Welcome to the Guild of Master Craftsmen.');
        });

        it('swings the door open behind them for two ticks, an invisible wall in the doorway, and shuts it', () => {
            // The wall and the swung leaf have no name, so the client lists neither: the server's tiles say what stands
            expect(craftingSwungOnServer).toEqual({ door: [2647], wall: [INVISIBLE_WALL], leaf: [[1532, 0]] });
            expect(objectAt(craftingSwung, 2647, CRAFTING_DOOR)).toBe(false);
            expect(objectAt(craftingShut, 2647, CRAFTING_DOOR)).toBe(true);
        });

        it('lets anyone out', () => {
            expect(craftingOut.shownBeside).toBe(1);
        });
    });

    describe("the Cooks' Guild", () => {
        it('turns away a player under level 32, telling them of the hat too', () => {
            expect(cooksShort.shownBeside).toBe(1);
            expect(cooksShort.text).toContain("Get your cooking level up to 32 and come back wearing a chef's hat.");
            expect(cooksShort.look.chat.map(line => line.text)).toContain("You need a cooking level of 32 to enter the Chef's Guild.");
        });

        it("turns away a cook without a chef's hat", () => {
            expect(cooksNoHat.text).toContain("You can't come in here unless you're wearing a chef's hat");
        });

        it("lets a cook in a chef's hat through the tick after they walk up", () => {
            expect(cooksIn.shownBeside).toBe(1);
        });
    });

    describe('the Fishing Guild', () => {
        it('keeps out a player under level 68', () => {
            expect(isTile(fishingShort.look, FISHING_DOOR)).toBe(false);
        });

        it('lets a fisher of 68 through the tick after they walk up', () => {
            expect(fishingIn.shownBeside).toBe(1);
        });
    });

    describe("the Champions' Guild", () => {
        it('turns away a player with fewer than 32 quest points', () => {
            expect(championsShort.shownBeside).toBe(1);
            expect(championsShort.text).toContain('You have not proved yourself worthy to enter here yet.');
            expect(championsShort.look.chat.map(line => line.text)).toContain("The door won't open - you need at least 32 Quest Points.");
            expect(championsShort.look.self.position.y).toBeGreaterThanOrEqual(CHAMPIONS_DOOR.y);
        });

        it('lets one with 32 in, welcomed by the Guild master, and out again', () => {
            expect(isTile(championsIn.look, CHAMPIONS_INSIDE)).toBe(true);
            expect(championsIn.text).toContain('Greetings bold adventurer. Welcome to the guild of Champions.');
            expect(isTile(championsOut.look, CHAMPIONS_DOOR)).toBe(true);
            expect(championsIn.heard).toEqual([BIG_DOOR_OPEN]);
            expect(championsOut.heard).toEqual([BIG_DOOR_OPEN]);
            expect(championsShort.heard).toEqual([]);
        });
    });

    describe('the Ranging Guild', () => {
        it('keeps out a ranger under level 40', () => {
            expect(isTile(rangingShort.look, RANGING_INSIDE)).toBe(false);
        });

        it('takes a ranger of 40 across its diagonal door the tick after they walk up', () => {
            expect(rangingIn.shownBeside).toBe(1);
        });
    });

    describe('the Magic Guild', () => {
        it('keeps out a mage under level 66', () => {
            expect(isTile(magicShort.look, MAGIC_INSIDE)).toBe(false);
        });

        it('lets a mage of 66 through the tick after they walk up, both leaves swinging open', () => {
            expect(magicIn.shownBeside).toBe(1);
            expect(magicIn.heard).toEqual([BIG_DOOR_OPEN]);
            expect(magicSwungOnServer).toEqual([
                [1523, 2585, 3087, 3],
                [1522, 2585, 3088, 1],
            ]);
        });
    });

    describe('the Mining Guild', () => {
        it('turns away a miner under level 60 at its door', () => {
            expect(miningShort.shownBeside).toBe(1);
            expect(miningShort.text).toContain("Sorry, but you're not experienced enough to go in there.");
        });

        it('lets a miner of 60 through its door the tick after they walk up', () => {
            expect(miningThrough.shownBeside).toBe(1);
        });

        it('turns away a miner under level 60 at its ladder the tick after they walk up', () => {
            expect(ladderShort.shownBeside).toBe(1);
            expect(ladderShort.text).toContain("Sorry, but you're not experienced enough to go in there.");
        });

        it('takes a miner of 60 down its ladder, held a second tick first, below where they stood', () => {
            expect(ladderDown.shownBeside).toBe(3);
            expect(ladderDown.look.self.position).toEqual({ x: ladderFrom.x, y: ladderFrom.y + 6400 });
        });
    });
});
