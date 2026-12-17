// The hospital desk's operations, offered to the intake assistant.
// agent-manifest.json loads this module through "actions.module"; each name in
// "actions.agentTools" becomes a model tool called website_<name>.
// Every action calls the same page method as the page's own buttons, and Kip acts it
// out on screen first (js/pilot.js) so the coordinator sees each step happen.
import { App } from "./app.js";
import { glanceDesk, readReportMoves, fillMoves, verdictMoves, doneMoves, loopsMoves } from "./js/pilot.js";

const typingSchema = (description) => ({
  type: "array",
  maxItems: 12,
  description,
  items: { type: "string", minLength: 3, maxLength: 24 },
});

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "read_desk",
      description:
        "Read this hospital's desk: the pairs waiting (opaque tokens, blood groups, how many unacceptable antigens, why the donor cannot give directly, status), today's date, the pool version, and whether names and a report are entered for intake. Never contains names. Changes nothing. Call it before answering about the pool and before registering.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        await glanceDesk();
        return App.page.modelState();
      },
    });

    actions.register({
      name: "read_intake_report",
      description:
        "Read the lab report the coordinator pasted, with every name replaced by [RECIPIENT] or [DONOR] by the page. Returns ok false with a reason when no report or no names are entered yet. Changes nothing in the pool.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        await readReportMoves();
        return App.page.readReport();
      },
    });

    actions.register({
      name: "fill_pair_check",
      description:
        "Put the values you read from the report into the page's check form, then run the plain-code check. Copy allele names exactly as written in the report (such as A*02:01), and list unacceptable antigens as antigen names (such as B7, DR4); use an empty list when the report says none. Returns ok true when every value checks out, or the problems by field. Does not register anything.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["recipient", "donor"],
        properties: {
          recipient: {
            type: "object",
            additionalProperties: false,
            required: ["bloodGroup", "typing", "unacceptable"],
            properties: {
              bloodGroup: { type: "string", enum: ["O", "A", "B", "AB"], description: "Recipient's ABO group from the report." },
              typing: typingSchema("Recipient's HLA alleles from the report, one per item."),
              unacceptable: { type: "array", maxItems: 30, description: "Antigens the report lists as unacceptable, or [] when none.", items: { type: "string", minLength: 2, maxLength: 8 } },
            },
          },
          donor: {
            type: "object",
            additionalProperties: false,
            required: ["bloodGroup", "typing", "age"],
            properties: {
              bloodGroup: { type: "string", enum: ["O", "A", "B", "AB"], description: "Donor's ABO group from the report." },
              typing: typingSchema("Donor's HLA alleles from the report, one per item."),
              age: { type: "integer", minimum: 0, maximum: 120, description: "Donor's age in years from the report." },
              renalArteries: { type: "integer", minimum: 1, maximum: 4, description: "Number of renal arteries if the report gives it." },
              egfr: { type: "integer", minimum: 0, maximum: 200, description: "Donor's eGFR or measured GFR if the report gives it." },
            },
          },
        },
      },
      execute: async (args) => {
        await fillMoves(args);
        const out = App.page.fillDraft(args);
        verdictMoves(out.ok, out.problems?.length || 0);
        return out;
      },
    });

    actions.register({
      name: "register_pair",
      description:
        "Register the pair in the check form with this hospital, after every value checks out. The page takes the names from its own boxes; never ask for them. Pass the poolVersion from the latest read_desk or fill_pair_check result. Returns the pair's token, or ok false with a reason. The coordinator confirms in a dialog first.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 0, maximum: 1000000, description: "poolVersion from the latest read_desk or fill_pair_check result." },
        },
      },
      execute: async (args) => {
        const out = await App.page.register(args.expectedVersion);
        if (out.ok) doneMoves(`Registered as ${out.token}`);
        return out;
      },
    });

    actions.register({
      name: "read_proposals",
      description:
        "Read the loops the MIRROR Exchange proposed that involve this hospital's pairs: each proposal's id, status (open, committed or released), how many hospitals it spans, each hospital's answer so far, this hospital's own answer, the deadline, and this hospital's pairs in it as tokens with blood groups. Never contains names. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        await loopsMoves();
        return App.page.proposalsForModel();
      },
    });

    actions.register({
      name: "confirm_exchange",
      description:
        "Send this hospital's final answer on one proposed loop to the MIRROR Exchange: yes to confirm, no to decline. The loop happens only if every hospital confirms; one no releases it. Call it only when the coordinator asks. The coordinator confirms in a dialog first. Returns the loop's new status, or ok false with a reason; if the Exchange did not answer, the outcome is unknown and the same answer can be sent again.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["proposal", "vote"],
        properties: {
          proposal: { type: "string", minLength: 6, maxLength: 62, description: "The proposal id from read_proposals." },
          vote: { type: "string", enum: ["yes", "no"], description: "yes to confirm the loop, no to decline it." },
        },
      },
      execute: (args) => App.page.sendVote(args.proposal, args.vote),
    });
  }
}

export const registerActions = SiteActions.registerActions;
