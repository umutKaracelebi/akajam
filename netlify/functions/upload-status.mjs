import { netlifyHandler } from "../../lib/context.mjs";
import { handleUploadStatus } from "../../lib/handlers.mjs";

export default netlifyHandler(handleUploadStatus);

export const config = { path: "/api/upload/status", method: ["GET"] };
