import { createContext } from "../../lib/context.mjs";
import { handleProcess } from "../../lib/handlers.mjs";

export default async (req, context) => handleProcess(req, await createContext(req, context));

export const config = { path: "/api/internal/process", method: ["POST"], background: true };
