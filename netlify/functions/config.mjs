import { createContext } from "../../lib/context.mjs";
import { handleConfig } from "../../lib/handlers.mjs";

export default async (req, context) => handleConfig(req, await createContext(req, context));

export const config = { path: "/api/config", method: ["GET"] };
