// The actions this hospital shares with other agent sites through its action bridge.
// When the MIRROR Exchange's assistant asks this hospital's policy desk about a donor
// offer, the bridge runs this read in a hidden frame on this hospital's own origin.
// It asks this hospital's server, which applies the hospital's private criteria and
// returns only the decision and its reason. The frame has no page and no session.

class BridgeActions {
  /** The sites allowed to ask: the MIRROR Exchange (filled in by the build). */
  static CALLERS = JSON.parse('{{callersJson}}');

  static registerActions(actions) {
    actions.register({
      name: "prescreen_offer",
      description:
        "Pre-screen one anonymised living donor offer for one of this hospital's waiting recipients, by the hospital's own criteria. Returns accept true or false with the reason. Changes nothing. Never send names.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["recipientToken", "donor"],
        properties: {
          recipientToken: { type: "string", minLength: 8, maxLength: 8, description: "The waiting recipient's token, such as AZ-K2P9D." },
          donor: {
            type: "object",
            additionalProperties: false,
            required: ["age"],
            properties: {
              age: { type: "integer", minimum: 18, maximum: 90, description: "Donor age in years." },
              egfr: { type: "integer", minimum: 10, maximum: 200, description: "Donor eGFR, if given." },
              renalArteries: { type: "integer", minimum: 1, maximum: 4, description: "Number of renal arteries, if given." },
              bmi: { type: "number", minimum: 10, maximum: 60, description: "Donor BMI, if given." },
            },
          },
        },
      },
      execute: BridgeActions.prescreen,
    });
  }

  static async prescreen(args) {
    const res = await fetch(new URL("/api/prescreen", location.origin), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offer: { recipientToken: args.recipientToken, donor: args.donor } }),
    });
    if (!res.ok) return { ok: false, reason: "The hospital's server did not answer.", field: "network" };
    const out = await res.json();
    return { ok: true, recipientToken: args.recipientToken, accept: Boolean(out.accept), reason: String(out.reason || "") };
  }
}

export const registerActions = BridgeActions.registerActions;
