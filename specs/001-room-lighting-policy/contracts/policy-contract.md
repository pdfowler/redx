# Policy Library Contract

The v0.1 public surface is `@redxdev/presence-lighting`.

```ts
const policy = new RoomLightingPolicy(configurations);
const decisions = policy.process(event);
const snapshot = policy.snapshot();
policy.restore(snapshot);

const runtime = new RoomLightingPolicyRuntime(policy, commandSink);
const outcome = await runtime.process(event);
```

`RoomLightingPolicy` is synchronous and has no I/O. Each accepted or rejected event produces a `DecisionTrace`. `RoomLightingPolicyRuntime` is responsible only for command delivery; it returns delivery results and never rolls policy state back on failure.

```ts
interface LightingCommandSink {
  execute(command: LightingCommand): Promise<CommandDelivery>;
}
```

The shipped `InMemoryLightingCommandSink` is for replay and tests. A later `@redxdev/ha` adapter owns the mapping from `outputId` and intent to Home Assistant service calls.
