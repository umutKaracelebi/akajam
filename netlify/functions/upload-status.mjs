import { createContext } from "../../lib/context.mjs";
import { handleUploadStatus } from "../../lib/handlers.mjs";

export default async (req, context) => handleUploadStatus(req, await createContext(req, context));

export const config = { path: "/api/upload/status", method: ["GET"] };
