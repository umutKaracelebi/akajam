import { createContext } from "../../lib/context.mjs";
import { handleJob } from "../../lib/handlers.mjs";

export default async (req, context) => handleJob(req, await createContext(req, context));

export const config = { path: "/api/job", method: ["GET"] };
