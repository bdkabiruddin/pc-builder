import { REFERENCES } from "../references";
import { componentRef, defineRule } from "../rule";
import type { Finding } from "../types";

export const caseBoardFormFactorRule = defineRule({
  id: "case.motherboard-form-factor",
  version: 1,
  group: "case",
  title: "Case supports the motherboard",
  description:
    "The case must accept the board's form factor; rear-connector (BTF) boards need a case with matching cut-outs.",
  severity: "critical",
  references: [REFERENCES.atxMotherboard, REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const pc = ctx.one("case");
    const board = ctx.one("motherboard");
    if (!pc || !board) return null;
    const findings: Finding[] = [];
    const affected = [componentRef(pc), componentRef(board)];
    const form = ctx.read({
      board: [board, "motherboard.form_factor"],
      supported: [pc, "case.motherboard_form_factors"],
    });
    if (!form.known) {
      findings.push(ctx.unknown("Motherboard fit unverified", [pc, board], form));
    } else if (form.values.supported.includes(form.values.board)) {
      findings.push(
        ctx.outcome({
          status: "compatible",
          title: `${form.values.board} board fits`,
          explanation: `${pc.product.name} supports ${form.values.supported.join(", ")} boards.`,
          affected,
          evidence: form.evidence,
        }),
      );
    } else {
      findings.push(
        ctx.outcome({
          status: "incompatible",
          title: `Case does not support ${form.values.board} boards`,
          explanation: `${board.product.name} is ${form.values.board}; ${pc.product.name} supports ${form.values.supported.join(", ")}.`,
          resolution: "Choose a case that lists this board size, or a smaller board.",
          affected,
          evidence: form.evidence,
        }),
      );
    }

    const backConnect = ctx.optional(board, "motherboard.back_connect");
    if (backConnect?.value === true) {
      const support = ctx.read({ support: [pc, "case.back_connect_support"] });
      if (!support.known) {
        findings.push(
          ctx.unknown("Rear-connector board support unverified", [pc, board], {
            missing: support.missing,
            evidence: [backConnect.evidence],
          }),
        );
      } else if (!support.values.support) {
        findings.push(
          ctx.outcome({
            status: "incompatible",
            title: "Rear-connector board needs a compatible case",
            explanation: `${board.product.name} has its connectors on the back of the PCB; ${pc.product.name} has no matching motherboard-tray cut-outs.`,
            resolution:
              "Choose a case that supports rear-connector (BTF / Project Zero) motherboards.",
            affected,
            evidence: [backConnect.evidence, ...support.evidence],
          }),
        );
      }
    }
    return findings;
  },
});

export const frontPanelHeadersRule = defineRule({
  id: "case.front-io-headers",
  version: 1,
  group: "case",
  title: "Front-panel USB ports have motherboard headers",
  description:
    "A front USB-C port needs a USB-C (key-A) header; front USB 3 Type-A ports need a 19-pin USB 3 header.",
  severity: "minor",
  references: [REFERENCES.frontPanelIo],
  defaults: {},
  evaluate(ctx) {
    const pc = ctx.one("case");
    const board = ctx.one("motherboard");
    if (!pc || !board) return null;
    const findings: Finding[] = [];
    const affected = [componentRef(pc), componentRef(board)];

    const usbC = ctx.read({
      ports: [pc, "case.front_usb_c_count"],
      headers: [board, "motherboard.usb_c_header_count"],
    });
    if (!usbC.known)
      findings.push(ctx.unknown("Front USB-C connection unverified", [pc, board], usbC));
    else if (usbC.values.ports > 0 && usbC.values.headers === 0) {
      findings.push(
        ctx.outcome({
          status: "limited",
          title: "Front USB-C port will not work",
          explanation: `${pc.product.name} has a front USB-C port, but ${board.product.name} has no front USB-C header.`,
          resolution: "Choose a board with a USB-C header if you need the front port.",
          affected,
          evidence: usbC.evidence,
        }),
      );
    }

    const usb3 = ctx.read({
      ports: [pc, "case.front_usb3_count"],
      headers: [board, "motherboard.usb3_header_count"],
    });
    if (!usb3.known)
      findings.push(ctx.unknown("Front USB 3 connection unverified", [pc, board], usb3));
    else if (usb3.values.ports > 0 && usb3.values.headers === 0) {
      findings.push(
        ctx.outcome({
          status: "limited",
          title: "Front USB 3 ports will not work",
          explanation: `${pc.product.name}'s front USB 3 Type-A ports need a 19-pin USB 3 header, which ${board.product.name} lacks.`,
          resolution: "Choose a board with a USB 3 header.",
          affected,
          evidence: usb3.evidence,
        }),
      );
    }

    if (findings.length === 0 && usbC.known && usb3.known) {
      findings.push(
        ctx.outcome({
          status: "compatible",
          title: "Front-panel USB headers available",
          explanation: "Every front USB port type on the case has a matching motherboard header.",
          affected,
          evidence: [...usbC.evidence, ...usb3.evidence],
        }),
      );
    }
    return findings;
  },
});

export const fanMountsRule = defineRule({
  id: "fans.mounts",
  version: 1,
  group: "case",
  title: "Case has room for all fans",
  description:
    "Included and additional case fans must not exceed the case's fan mounting positions.",
  severity: "minor",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const pc = ctx.one("case");
    const packs = ctx.all("case_fan");
    if (!pc || packs.length === 0) return null;
    const mounts = ctx.read({
      mounts: [pc, "case.fan_mounts"],
      included: [pc, "case.included_fan_count"],
    });
    if (!mounts.known)
      return ctx.unknown("Fan mounting positions unverified", [pc, ...packs], mounts);
    const added = packs.reduce(
      (sum, pack) => sum + (ctx.optional(pack, "fan.pack_count")?.value ?? 1) * pack.quantity,
      0,
    );
    const total = added + mounts.values.included;
    const affected = [componentRef(pc), ...packs.map(componentRef)];
    if (total > mounts.values.mounts) {
      return ctx.outcome({
        status: "attention",
        title: `${total} fans for ${mounts.values.mounts} mounting positions`,
        explanation: `${mounts.values.included} included + ${added} added fans exceed ${pc.product.name}'s ${mounts.values.mounts} fan positions. Radiator fans also occupy positions.`,
        resolution: "Reduce the number of fans or replace the included fans.",
        affected,
        evidence: mounts.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: `${total} of ${mounts.values.mounts} fan positions used`,
      explanation: "All case fans have mounting positions (radiator fans may share some of them).",
      affected,
      evidence: mounts.evidence,
    });
  },
});

export const fanHeadersRule = defineRule({
  id: "fans.headers",
  version: 1,
  group: "case",
  title: "Enough fan headers",
  description:
    "Added case fans, cooler fans and a liquid-cooler pump each need a motherboard fan header, unless a hub or splitter is used.",
  severity: "minor",
  references: [REFERENCES.manufacturerSpecs],
  defaults: {},
  evaluate(ctx) {
    const board = ctx.one("motherboard");
    if (!board) return null;
    const packs = ctx.all("case_fan");
    const cooler = ctx.one("cpu_cooler");
    if (packs.length === 0 && !cooler) return null;
    const headers = ctx.read({ headers: [board, "motherboard.fan_header_count"] });
    const involved = [board, ...packs, ...(cooler ? [cooler] : [])];
    if (!headers.known) return ctx.unknown("Fan header availability unverified", involved, headers);
    let needed = packs.reduce(
      (sum, pack) => sum + (ctx.optional(pack, "fan.pack_count")?.value ?? 1) * pack.quantity,
      0,
    );
    if (cooler) {
      needed += ctx.optional(cooler, "cooler.fan_count")?.value ?? 0;
      if (ctx.optional(cooler, "cooler.type")?.value === "liquid") needed += 1;
    }
    const affected = involved.map(componentRef);
    if (needed > headers.values.headers) {
      return ctx.outcome({
        status: "limited",
        title: `${needed} fans/pumps for ${headers.values.headers} headers`,
        explanation: `${board.product.name} has ${headers.values.headers} fan/pump headers; ${needed} devices need one. Splitters or a powered fan hub are required, and split fans share one speed curve.`,
        resolution: "Use PWM splitters or a powered hub; keep the pump on its own header.",
        affected,
        evidence: headers.evidence,
      });
    }
    return ctx.outcome({
      status: "compatible",
      title: `${needed} of ${headers.values.headers} fan headers used`,
      explanation: "Every fan and pump can be connected to its own header.",
      affected,
      evidence: headers.evidence,
    });
  },
});
