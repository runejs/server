import { Rights } from '@engine/world/actor/player/rights';

export enum PrivateChatMode {
    PUBLIC = 0,
    FRIENDS = 1,
    OFF = 2,
}

/** What a friends list shows of a friend: 0 is Offline, else the world they are on. We have one. */
const OFFLINE = 0;
const OUR_WORLD = 1;

/** The names the 435's client has room for on its ignore list (Game.ignoreList). It fails on more. */
const IGNORE_LIMIT = 100;

/** All that this module knows of a player: who they are, and how to tell their client something. */
export interface SocialPlayer {
    readonly username: string;
    readonly rights: Rights;
    readonly outgoingPackets: {
        updateIgnoreList(names: readonly string[]): void;
        updateFriendStatus(friendName: string, worldId: number): void;
        sendPrivateMessage(sender: Pick<SocialPlayer, 'username' | 'rights'>, message: number[]): void;
        echoPrivateMessage(recipient: string, message: number[]): void;
        chatboxMessage(message: string): void;
    };
}

/** What a player's save keeps of theirs. An older save may lack any of it. */
export interface SavedSocial {
    friends?: string[];
    ignored?: string[];
    chatMode?: PrivateChatMode;
}

/** A player's friends, whom they ignore, and their private chat. Names are in lower case. Only `Social` changes it. */
export class SocialAccount {
    public friends: readonly string[] = [];
    public ignored: readonly string[] = [];
    public chatMode: PrivateChatMode = PrivateChatMode.PUBLIC;

    public constructor(public readonly player: SocialPlayer) {}

    public get name(): string {
        return this.player.username.toLowerCase();
    }

    public restore({ friends, ignored, chatMode }: SavedSocial): void {
        this.friends = friends ?? [];
        this.ignored = ignored ?? [];
        this.chatMode = chatMode ?? PrivateChatMode.PUBLIC;
    }
}

const isAdministrator = (account: SocialAccount): boolean => account.player.rights === Rights.ADMIN;

/**
 * Whether a player online shows as online to another (Lost City 377's FriendServerRepository.isVisibleTo): not to whom
 * they ignore, not with private chat off, and with it on friends only to whom they have on their own list. An
 * administrator sees everyone.
 */
const visibleTo = (viewer: SocialAccount, other: SocialAccount): boolean => {
    if (isAdministrator(viewer)) {
        return true;
    }
    if (other.ignored.includes(viewer.name)) {
        return false;
    }
    switch (other.chatMode) {
        case PrivateChatMode.OFF:
            return false;
        case PrivateChatMode.FRIENDS:
            return other.friends.includes(viewer.name);
        default:
            return true;
    }
};

/**
 * Friends, ignores, private chat and private messages, for all of a world's players. Whatever changes how a player
 * shows (logging in or out, their private chat, who is on their two lists) is told to everyone who has them as a
 * friend, as Lost City's friend server does.
 */
export class Social {
    private readonly online = new Map<string, SocialAccount>();

    /** @param playerExists Whether there is a player of that name, online or not: only they can go on a list. */
    public constructor(private readonly playerExists: (name: string) => boolean) {}

    public loggedIn(account: SocialAccount): void {
        this.online.set(account.name, account);
        // The client keeps no list of its own from one login to the next
        account.player.outgoingPackets.updateIgnoreList(account.ignored.slice(0, IGNORE_LIMIT));
        account.friends.forEach(friend => this.tell(account, friend));
        this.tellFollowers(account);
    }

    /** However the player left: by the button, a lost connection or the server. */
    public loggedOut(account: SocialAccount): void {
        if (this.online.get(account.name) === account) {
            this.online.delete(account.name);
        }
        this.tellFollowers(account);
    }

    public addFriend(account: SocialAccount, name: string): void {
        const friend = name.toLowerCase();
        if (account.friends.includes(friend) || !this.playerExists(friend)) {
            return;
        }
        account.friends = [...account.friends, friend];
        this.tell(account, friend);
        // With private chat on friends, the new friend may see the player from now on
        this.tellFollowers(account);
    }

    public removeFriend(account: SocialAccount, name: string): void {
        account.friends = account.friends.filter(friend => friend !== name.toLowerCase());
        this.tellFollowers(account);
    }

    public addIgnored(account: SocialAccount, name: string): void {
        const ignored = name.toLowerCase();
        if (account.ignored.includes(ignored) || account.ignored.length >= IGNORE_LIMIT || !this.playerExists(ignored)) {
            return;
        }
        account.ignored = [...account.ignored, ignored];
        this.tellFollowers(account);
    }

    public removeIgnored(account: SocialAccount, name: string): void {
        const ignored = name.toLowerCase();
        if (account.ignored.includes(ignored)) {
            account.ignored = account.ignored.filter(other => other !== ignored);
            this.tellFollowers(account);
        }
    }

    public setChatMode(account: SocialAccount, chatMode: PrivateChatMode): void {
        if (account.chatMode !== chatMode) {
            account.chatMode = chatMode;
            this.tellFollowers(account);
        }
    }

    /**
     * Delivers a message, in the client's own packed form, or tells its sender that the one it is for is not online: on six films, the first of
     * 6 June 2006 (1ITDFFB7aiI, 6:45), and in OSRS (559 t40).
     */
    public sendMessage(sender: SocialAccount, recipientName: string, message: number[]): void {
        const recipient = this.online.get(recipientName.toLowerCase());
        if (!recipient) {
            sender.player.outgoingPackets.chatboxMessage('Unable to send message - player unavailable.');
        } else {
            recipient.player.outgoingPackets.sendPrivateMessage(sender.player, message);
            // The 435's client writes the sender's own "To ..." line only when the message comes back to it
            sender.player.outgoingPackets.echoPrivateMessage(recipient.name, message);
        }
    }

    /** Whether a player online shows as online to another: what their private chat and their two lists come to. */
    public shows(other: SocialAccount, viewer: SocialAccount): boolean {
        return visibleTo(viewer, other);
    }

    /** Tells a player how one of their friends shows. */
    private tell(viewer: SocialAccount, friendName: string): void {
        const friend = this.online.get(friendName);
        viewer.player.outgoingPackets.updateFriendStatus(friendName, friend && visibleTo(viewer, friend) ? OUR_WORLD : OFFLINE);
    }

    /** Tells everyone who has the player as a friend how they show now. */
    private tellFollowers(account: SocialAccount): void {
        for (const follower of this.online.values()) {
            if (follower.friends.includes(account.name)) {
                this.tell(follower, account.name);
            }
        }
    }
}
