# Data Model

## Room lighting configuration

| Field           | Rules                                                             |
| --------------- | ----------------------------------------------------------------- |
| `roomId`        | Unique, non-empty identifier matching the Node-RED room name.     |
| `outputId`      | Opaque output route. Only an adapter maps it to HA scenes/lights. |
| `gracePeriodMs` | Non-negative integer. Zero transitions directly to off.           |
| `intents`       | Must include `normal`, `grace`, and `off`.                        |

## Room policy state

| Field             | Meaning                                                         |
| ----------------- | --------------------------------------------------------------- |
| `phase`           | `vacant`, `occupied`, `grace`, or `manual_hold`.                |
| `lastEventAt`     | Last accepted event timestamp; rejects older events.            |
| `graceStartedAt`  | Immutable start of the current grace interval.                  |
| `manualHoldAt`    | The manual event that entered manual hold.                      |
| `commandSequence` | Per-room monotonic sequence used for deterministic command IDs. |

## Transitions

| Current        | Event                           | Next        | Command |
| -------------- | ------------------------------- | ----------- | ------- |
| vacant         | occupied presence               | occupied    | normal  |
| occupied       | vacant presence                 | grace       | grace   |
| grace          | occupied presence before expiry | occupied    | normal  |
| grace          | time at/after expiry            | vacant      | off     |
| occupied/grace | manual override                 | manual_hold | none    |
| manual_hold    | newer vacant presence           | vacant      | none    |

Duplicate state observations emit no command. Events older than `lastEventAt` record a rejected trace and leave state unchanged.
