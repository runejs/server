# Client releases

What the server knows of a player's client, and how it turns away one that is too old.

- [The release id at login](#the-release-id-at-login)
- [Turning a client away](#turning-a-client-away)
- [After login: version and features](#after-login-version-and-features)
- [Passwords](#passwords)

## The release id at login

A release client sends its release id with its login. The revision stays 435. After the password and its
terminating 0, inside the login block's RSA part, it writes:

| Bytes | Value |
|---|---|
| 1 | The marker `0x52` (`R`). |
| 4 | The release id, a big-endian int: `YYMMDDNN`, the release's date and the patch that day (`26121801` is 2026-12-18, patch 1). |

A login with no marker after the password (a development build, a client from before release ids, any other 435
client) has release id 0. So does one with any other byte there, or with fewer than five bytes left.

The login server (`src/server/login`) reads it. It is the server's own: the `@runejs/login-server` package it
replaces stops reading at the password.

## Turning a client away

The server config's `minimumClientRelease` is the oldest release the server takes. A login whose release id is
lower, or 0, is answered with code 6 ("RuneScape has been updated") before the credentials are checked and before
any game session exists. Unset, every client may log in, marked or not.

The login server reads the config at each login, so a change takes effect at the next one. The log says which
release each login came with, and why one was turned away.

Every client that sends a release id takes a data file of up to 256 MiB, so with `minimumClientRelease` set, the
cache build may make one that large (as with `minimumClientVersion` 5).

## After login: version and features

Older checks still run once the player is in, after the client reports itself (opcode 200):

- `minimumClientVersion`: the release version in the report's low 16 bits. A client below it is told to update,
  with `clientDownload`, and logged out. The login gate covers what it does for any client that sends a release
  id; it stays for servers that set no `minimumClientRelease`.
- The feature bits in the report's high 16: a server with `sequenceFormat` 'newer' turns away a client without
  bit 2, which reads group 64 (see [Sequences and the client](MODS.md#sequences-and-the-client)).

## Passwords

The login server never logs a password: a login is logged as `Login request: <username> (release <id>)`. A
password reaches the game server only as a salted scrypt hash.
