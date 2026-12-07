// The kit's config (kit/config/knip.mjs), with what this app adds.
import {appKnip} from "./kit/config/knip.mjs";

export default appKnip({entry: ["src/backend/index.ts!", "src/backend/preload.ts!"], ignoreBinaries: ["electron"]});
