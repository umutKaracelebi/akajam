import { createContext } from "../../lib/context.mjs";
import { handleSubmit } from "../../lib/handlers.mjs";

export default async (req, context) => handleSubmit(req, await createContext(req, context));

export const config = { path: "/api/submit", method: ["POST"] };
