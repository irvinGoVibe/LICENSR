import { choice, TEMPLATES } from "../src/domain";
import { runWorkflowControls } from "../src/workflowControls";

const [template, root] = process.argv.slice(2);
if (!root || Bun.env.ONCHAIN_BACKEND !== "simulator") throw new Error("The control runner requires a temporary directory and the simulator");
console.log(JSON.stringify(await runWorkflowControls(choice(template, TEMPLATES, "template"), root)));
