import { netlifyHandler } from "../../lib/context.mjs";
import { handleProcess } from "../../lib/handlers.mjs";

export default netlifyHandler(handleProcess);

export const config = { path: "/api/internal/process", method: ["POST"], background: true };
