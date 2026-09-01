import { createFlagsDiscoveryEndpoint } from "flags/next";
import { getProviderData } from "@flags-sdk/vercel";
import { waitlist } from "@/flags";

export const GET = createFlagsDiscoveryEndpoint(() => getProviderData({ waitlist }));
