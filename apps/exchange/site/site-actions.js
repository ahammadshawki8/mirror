// The Exchange's operations, offered to Kip, the Exchange coordinator.
// Each action calls the same page method as the page's own buttons, and Kip acts it
// out on screen first, so the visitor sees each step happen.
import { App } from "./app.js";
import { glanceRound, screenMoves, replanMoves } from "./exchange-moves.js";


class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "read_round",
      description:
        "Read the latest matching round: its id, the loops in its current plan, and for each offer the donor and recipient tokens, the receiving hospital and its partner tool, the donor's age, eGFR, renal arteries and BMI, and the pre-screen answer so far. Also each hospital's link. Never contains names or medical records. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        await glanceRound();
        return App.page.roundForModel();
      },
    });

    actions.register({
      name: "check_prescreen",
      description:
        "Get the receiving hospital's own server's pre-screen answer on one offer, signed by that hospital, and keep it for this round. Call it after asking that hospital's policy desk, to confirm the answer. Returns accept true or false with the hospital's reason. Asking again returns the same answer.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["donorToken", "recipientToken"],
        properties: {
          donorToken: { type: "string", minLength: 8, maxLength: 8, description: "The donor's pair token in the offer." },
          recipientToken: { type: "string", minLength: 8, maxLength: 8, description: "The recipient's pair token in the offer." },
          policyDeskSaid: { type: "string", enum: ["accept", "decline"], description: "What the hospital's policy desk answered, if it was asked." },
        },
      },
      execute: async (args) => {
        await screenMoves(args.donorToken, args.recipientToken);
        return App.page.prescreen(args.donorToken, args.recipientToken, args.policyDeskSaid);
      },
    });

    actions.register({
      name: "plan_round",
      description:
        "The latest round's plan given every pre-screen answer so far: the arbiter is re-run without declined offers, and the new loops and transplant count come back. Asking again with no new answers returns the same plan.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        await replanMoves();
        return App.page.replan();
      },
    });

    actions.register({
      name: "propose_loop",
      description:
        "Propose one loop from the latest round to its hospitals for the all-hospitals commit. Every offer in it must be pre-screened and accepted. Call it only when the visitor asks. The visitor confirms in a dialog first. Each hospital's coordinator then answers on their own site.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["round", "loopKey"],
        properties: {
          round: { type: "string", minLength: 6, maxLength: 42, description: "The round id from read_round." },
          loopKey: { type: "string", minLength: 9, maxLength: 62, description: "The loop's key from read_round, such as C:AH-ABCDE,AZ-FGHJK." },
        },
      },
      execute: (args) => App.page.propose(args.round, args.loopKey),
    });
  }
}

export const registerActions = SiteActions.registerActions;
