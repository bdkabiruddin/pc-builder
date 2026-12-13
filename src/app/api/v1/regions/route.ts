import { REGIONS } from "@/domain/pricing/regions";
import { apiHandler, json } from "@/server/http/api";
import { defaultRegion } from "@/server/pricing/user-region";

/** Countries users can choose, each with its currency. */
export const GET = apiHandler("regions.list", async () =>
  json({ default: defaultRegion().code, items: REGIONS }),
);
