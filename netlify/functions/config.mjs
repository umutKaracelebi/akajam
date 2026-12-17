import { netlifyHandler } from "../../lib/context.mjs";
import { handleConfig } from "../../lib/handlers.mjs";

export default netlifyHandler(handleConfig);

export const config = { path: "/api/config", method: ["GET"] };
