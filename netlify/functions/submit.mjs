import { netlifyHandler } from "../../lib/context.mjs";
import { handleSubmit } from "../../lib/handlers.mjs";

export default netlifyHandler(handleSubmit);

export const config = { path: "/api/submit", method: ["POST"] };
