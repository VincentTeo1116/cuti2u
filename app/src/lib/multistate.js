// A free-text request that names two or more states ("Sabah and Kuching, 5D4N") becomes a multi-state plan, the same one the trip planner form builds.
// The form asks where the traveller arrives; free text cannot, so we ASSUME the main airport of the first state named and a one-way trip that ends in the
// last state named. The plan summary shows these airports, so the assumption is visible and the user can correct it in the form.
import { findRegions } from "./nlu.js";
import { GATEWAYS } from "../../public/gateways.js";
import { validatePlan, todayMY } from "../../public/plan.js";

const gatewayOf = (state) => GATEWAYS.find((g) => g.region === state)?.id || null;

export function inferPlan(message, days) {
  const states = findRegions(message);
  if (states.length < 2 || !Number.isInteger(days) || days < 2) return null;
  const withGate = states.filter(gatewayOf);
  if (!withGate.length) return null;
  const v = validatePlan({ states, from: gatewayOf(withGate[0]), to: gatewayOf(withGate.at(-1)), days }, { today: todayMY() });
  return v.ok ? v.plan : null; // anything the form would refuse (too many states, too few days) just keeps the old single-state behaviour
}
