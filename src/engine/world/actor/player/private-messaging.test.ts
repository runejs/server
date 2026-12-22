jest.mock('@engine/world', () => ({ activeWorld: { playerList: [], findPlayer: jest.fn() } }));
jest.mock('@engine/world/actor/player/player', () => ({ Rights: { ADMIN: 2, MOD: 1, USER: 0 } }));

import { activeWorld } from '@engine/world';
import type { Player } from './player';
import { PrivateChatMode, PrivateMessaging } from './private-messaging';

/** Who shows as online to whom (Lost City 377's friend server), and who is told when it changes. */
describe('the friends list', () => {
    const world = activeWorld as unknown as { playerList: (Player | null)[]; findPlayer: jest.Mock };
    /** What each player's client has been told last of each friend: 0 offline, 1 our world. */
    const told = new Map<string, Record<string, number>>();

    const online = (username: string, friendsList: string[] = [], privateChatMode = PrivateChatMode.PUBLIC, rights = 0): Player => {
        const shown: Record<string, number> = {};
        told.set(username, shown);
        const player = {
            username,
            rights,
            friendsList,
            ignoreList: [] as string[],
            settings: { privateChatMode },
            outgoingPackets: { updateFriendStatus: (name: string, worldId: number) => (shown[name] = worldId) },
        } as unknown as Player;
        world.playerList.push(player);
        return player;
    };
    const leave = (player: Player): void => {
        world.playerList.splice(world.playerList.indexOf(player), 1);
        PrivateMessaging.playerLoggedOut(player);
    };
    const shows = (viewer: string, friend: string): number | undefined => told.get(viewer)![friend];

    beforeEach(() => {
        // The world has empty places in its list
        world.playerList = [null];
        world.findPlayer.mockImplementation((name: string) => world.playerList.find(player => player?.username === name) ?? null);
        told.clear();
    });

    it('shows a friend as online the moment they are added', () => {
        const ann = online('ann');
        online('bob');
        ann.friendsList.push('bob');
        PrivateMessaging.friendAdded(ann, 'Bob');
        expect(shows('ann', 'bob')).toBe(1);
        ann.friendsList.push('carl');
        PrivateMessaging.friendAdded(ann, 'carl');
        expect(shows('ann', 'carl')).toBe(0);
    });

    it('shows one whose private chat is on friends only once they have added the viewer too', () => {
        const ann = online('ann', ['bob']);
        const bob = online('bob', [], PrivateChatMode.FRIENDS);
        PrivateMessaging.friendAdded(ann, 'bob');
        expect(shows('ann', 'bob')).toBe(0);
        bob.friendsList.push('ann');
        PrivateMessaging.friendAdded(bob, 'ann');
        expect(shows('ann', 'bob')).toBe(1);
        bob.friendsList.length = 0;
        PrivateMessaging.listsChanged(bob);
        expect(shows('ann', 'bob')).toBe(0);
    });

    it('follows private chat as it is set, and off hides from all but an administrator', () => {
        online('ann', ['bob']);
        online('admin', ['bob'], PrivateChatMode.PUBLIC, 2);
        const bob = online('bob', ['ann']);
        const set = (mode: PrivateChatMode) => {
            bob.settings.privateChatMode = mode;
            PrivateMessaging.privateChatModeChanged(bob);
            return [shows('ann', 'bob'), shows('admin', 'bob')];
        };
        expect(set(PrivateChatMode.OFF)).toEqual([0, 1]);
        expect(set(PrivateChatMode.FRIENDS)).toEqual([1, 1]);
        expect(set(PrivateChatMode.PUBLIC)).toEqual([1, 1]);
    });

    it('hides a player from whom they ignore, until they no longer do', () => {
        online('ann', ['bob']);
        const bob = online('bob');
        bob.ignoreList.push('ann');
        PrivateMessaging.listsChanged(bob);
        expect(shows('ann', 'bob')).toBe(0);
        bob.ignoreList.length = 0;
        PrivateMessaging.listsChanged(bob);
        expect(shows('ann', 'bob')).toBe(1);
    });

    it('tells friends of a login and of a logout, and nobody else', () => {
        online('ann', ['bob']);
        online('carl');
        const bob = online('bob', ['ann', 'dora']);
        PrivateMessaging.playerLoggedIn(bob);
        expect(shows('ann', 'bob')).toBe(1);
        expect(told.get('bob')).toEqual({ ann: 1, dora: 0 });
        leave(bob);
        expect(shows('ann', 'bob')).toBe(0);
        expect(told.get('carl')).toEqual({});
    });
});
