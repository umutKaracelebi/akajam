import { createContext } from "../../lib/context.mjs";
import { handleUploadChunk } from "../../lib/handlers.mjs";

export default async (req, context) => handleUploadChunk(req, await createContext(req, context));

export const config = { path: "/api/upload/chunk", method: ["PUT"] };
