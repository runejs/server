import type { Rights } from '@engine/world/actor/player/rights';
import { PrivateChatMode, Social, SocialAccount } from './social';

/** Who shows as online to whom (Lost City 377's friend server), and who is told when it changes. */
describe('the friends list', () => {
    let social: Social;
    /** What each player's client has been told last of each friend: 0 offline, 1 our world. */
    const told = new Map<string, Record<string, number>>();
    /** The ignore list each player's client was given at login. */
    const ignoring = new Map<string, string[]>();
    /** The messages each player's client has been sent, their own that came back among them. */
    const messages = new Map<string, string[]>();

    const online = (username: string, friends: string[] = [], chatMode = PrivateChatMode.PUBLIC, rights: Rights = 0): SocialAccount => {
        const shown: Record<string, number> = {};
        const seen: string[] = [];
        told.set(username, shown);
        messages.set(username, seen);
        const account = new SocialAccount({
            username,
            rights,
            outgoingPackets: {
                updateIgnoreList: names => ignoring.set(username, [...names]),
                updateFriendStatus: (name, worldId) => (shown[name] = worldId),
                sendPrivateMessage: (sender, message) => seen.push(`from ${sender.username}: ${message}`),
                echoPrivateMessage: (recipient, message) => seen.push(`to ${recipient}: ${message}`),
                chatboxMessage: message => seen.push(message),
            },
        });
        account.restore({ friends, chatMode });
        social.loggedIn(account);
        return account;
    };
    const shows = (viewer: string, friend: string): number | undefined => told.get(viewer)![friend];

    beforeEach(() => {
        social = new Social(name => name !== 'nobody');
        told.clear();
        messages.clear();
    });

    it('shows a friend as online the moment they are added', () => {
        const ann = online('ann');
        online('bob');
        social.addFriend(ann, 'Bob');
        expect(shows('ann', 'bob')).toBe(1);
        social.addFriend(ann, 'carl');
        expect(shows('ann', 'carl')).toBe(0);
    });

    it('shows one whose private chat is on friends only once they have added the viewer too', () => {
        const ann = online('ann');
        const bob = online('bob', [], PrivateChatMode.FRIENDS);
        social.addFriend(ann, 'bob');
        expect(shows('ann', 'bob')).toBe(0);
        social.addFriend(bob, 'ann');
        expect(shows('ann', 'bob')).toBe(1);
        social.removeFriend(bob, 'ann');
        expect(shows('ann', 'bob')).toBe(0);
    });

    it('follows private chat as it is set, and off hides from all but an administrator', () => {
        online('ann', ['bob']);
        online('admin', ['bob'], PrivateChatMode.PUBLIC, 2);
        const bob = online('bob', ['ann']);
        const set = (mode: PrivateChatMode) => {
            social.setChatMode(bob, mode);
            return [shows('ann', 'bob'), shows('admin', 'bob')];
        };
        expect(set(PrivateChatMode.OFF)).toEqual([0, 1]);
        expect(set(PrivateChatMode.FRIENDS)).toEqual([1, 1]);
        expect(set(PrivateChatMode.PUBLIC)).toEqual([1, 1]);
    });

    it('hides a player from whom they ignore, until they no longer do', () => {
        online('ann', ['bob']);
        const bob = online('bob');
        social.addIgnored(bob, 'ann');
        expect(shows('ann', 'bob')).toBe(0);
        social.removeIgnored(bob, 'ann');
        expect(shows('ann', 'bob')).toBe(1);
    });

    it('tells friends of a login and of a logout, and nobody else', () => {
        online('ann', ['bob']);
        online('carl');
        const bob = online('bob', ['ann', 'dora']);
        expect(shows('ann', 'bob')).toBe(1);
        expect(told.get('bob')).toEqual({ ann: 1, dora: 0 });
        social.loggedOut(bob);
        expect(shows('ann', 'bob')).toBe(0);
        expect(told.get('carl')).toEqual({});
    });

    it('puts a name on a list once, and only that of a player', () => {
        const ann = online('ann');
        for (const name of ['bob', 'Bob', 'nobody']) {
            social.addFriend(ann, name);
            social.addIgnored(ann, name);
        }
        expect(ann.friends).toEqual(['bob']);
        expect(ann.ignored).toEqual(['bob']);
        expect(told.get('ann')).toEqual({ bob: 0 });
    });

    it('gives the client its ignore list at login, no longer than it has room for', () => {
        const ann = online('ann');
        expect(ignoring.get('ann')).toEqual([]);
        const names = Array.from({ length: 130 }, (_, index) => `scammer${index}`);
        names.slice(0, 101).forEach(name => social.addIgnored(ann, name));
        expect(ann.ignored).toEqual(names.slice(0, 100));
        ann.restore({ ignored: names });
        social.loggedIn(ann);
        expect(ignoring.get('ann')).toEqual(names.slice(0, 100));
    });

    it('delivers a message and sends it back to its writer, and does neither for one who is away', () => {
        const ann = online('ann');
        online('bob');
        social.sendMessage(ann, 'Bob', [1, 2]);
        social.sendMessage(ann, 'carl', [3]);
        expect(messages.get('bob')).toEqual(['from ann: 1,2']);
        expect(messages.get('ann')).toEqual(['to bob: 1,2', 'Unable to send message - player unavailable.']);
    });
});
