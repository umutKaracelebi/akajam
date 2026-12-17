import { netlifyHandler } from "../../lib/context.mjs";
import { handleUploadChunk } from "../../lib/handlers.mjs";

export default netlifyHandler(handleUploadChunk);

export const config = { path: "/api/upload/chunk", method: ["PUT"] };
