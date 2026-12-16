// The actions this hospital shares with other agent sites through its action bridge.
// Tier 1 shares none: a partner that calls this hospital's network gets answers from
// its public instructions only. The policy pre-screen read arrives in Tier 3.
class BridgeActions {
  static registerActions() {}
}

export const registerActions = BridgeActions.registerActions;
