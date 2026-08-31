/** The consumer-side setup, shared by the welcome page, token page, and emails. */

export const REGISTRY_TOKEN_VAR = "KLOQ_REGISTRY_TOKEN";

export const COMPONENTS_JSON_SNIPPET = `{
  "registries": {
    "@kloq": {
      "url": "https://kloq.dev/r/{name}.json",
      "headers": { "Authorization": "Bearer \${${REGISTRY_TOKEN_VAR}}" }
    }
  }
}`;

export const ADD_COMMAND = "npx shadcn@latest add @kloq/kloq";

export const envLine = (token: string) => `${REGISTRY_TOKEN_VAR}=${token}`;
