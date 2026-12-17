import { createContext } from "../../lib/context.mjs";
import { handleUploadInit } from "../../lib/handlers.mjs";

export default async (req, context) => handleUploadInit(req, await createContext(req, context));

export const config = { path: "/api/upload/init", method: ["POST"] };
