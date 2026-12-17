import { netlifyHandler } from "../../lib/context.mjs";
import { handleUploadInit } from "../../lib/handlers.mjs";

export default netlifyHandler(handleUploadInit);

export const config = { path: "/api/upload/init", method: ["POST"] };
