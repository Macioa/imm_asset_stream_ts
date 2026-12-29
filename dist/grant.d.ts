import type { Grant, RequestGrant } from "./types.ts";
type ExtraHeaders = Record<string, string>;
type HttpGrantOptions = {
    url: string;
    /** Extra headers, or a function that returns them for each request */
    headers?: ExtraHeaders | (() => ExtraHeaders | Promise<ExtraHeaders>);
    credentials?: RequestCredentials;
    fetch?: typeof fetch;
};
declare const readGrant: (body: Record<string, unknown>, base: string) => Grant;
declare const httpGrant: ({ url, headers, credentials, fetch: send, }: HttpGrantOptions) => RequestGrant;
export { httpGrant, readGrant };
export type { HttpGrantOptions };
