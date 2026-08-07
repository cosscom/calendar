# sync/inngest

Inngest function definitions: thin parse → use-case wrappers, keyed by
`connectionId` with `limit: 1` so inbound and outbound never interleave for one
connection. Milestone 3.
