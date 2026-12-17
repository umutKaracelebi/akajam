import { netlifyHandler } from "../../lib/context.mjs";
import { handleJob } from "../../lib/handlers.mjs";

export default netlifyHandler(handleJob);

export const config = { path: "/api/job", method: ["GET"] };
