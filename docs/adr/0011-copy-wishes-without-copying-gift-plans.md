# Copy wishes without copying gift plans

ADR 0013 further restricts Move to lists that have never opened for gift shopping, so its availability cannot reveal hidden gift activity.

Copy wishes into new identities while preserving the source and its planning history. This lets recipients reuse archived event wishes without moving reservations, discussions, contributions, spending, or notifications into a new audience. Product groups remain whole and destinations must have exactly the same recipients.

Move is limited to active wishes with no retained planning history, including cancelled activity. Check that constraint with permissions and revisions in the same transaction as the move; report only a generic inability to move, without identifying hidden activity. Creating a destination and reusing its wishes is atomic, and duplicates require explicit confirmation. Ideas retain their existing private assignments and are not converted into wishes. See [issue #305](https://github.com/Affolder-Creative/little-hint/issues/305).
