# sync/infra/google

`GoogleCalendarAdapter` — and the anti-corruption layer that maps Google
payloads to our `ExternalEvent` shape. Google's recurrence and timezone quirks
are contained here and nowhere else. Milestone 3.
